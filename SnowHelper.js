var sdk = require("./lib/sdk");
var request = require('request');
var Promise = require('bluebird');
var request = Promise.promisify(request);
var redisOperations = require('./redisOperations.js');
let logs = require("./logger");
const logger = logs.LOG;
const momentTZ = require("moment-timezone");
const { config } = require("bluebird");
const conf = require('./config.json');

/*Functions written by Kore. Untouched unless noted */
function convertToESTTimeZone(timestamp) {
    const date = momentTZ.tz(timestamp, "America/New_York");
    return `${date.format("ddd MMM DD YYYY")} at ${date.format("hh:mm:ss a")}`
}

//BSMH added deletion of OAuth token
function clearRedisData(visitorId) {
    logger.info('deleting redis data and user entry for', visitorId);
    redisOperations.deleteRedisData('data:' + visitorId);
    redisOperations.deleteRedisData('user:' + visitorId);
    redisOperations.deleteRedisData('token:' + visitorId);
}
function downloadFile(fileUrl) {
    return new Promise((resolve, reject) => {
        const options = {
            'encoding': null,
            'url': fileUrl
        }
        request(options, (err, res, data) => {
            if (err) {
                reject("download failed")
            }
            if (res && res.headers && res.headers["content-length"]) {
                var sizeOfFile = res.headers["content-length"]
                // logger.info("==========File Res=======\n",sizeOfFile,"\n==========")
                if (sizeOfFile / 1024 > 1024) {
                    reject("file is grater than 1 MB")
                }
            }
            logger.info('dataaaa======\n\n', data)
            resolve(data)
        })
    })
}

function getChatHistory(data) {
    return new Promise((resolve, reject) => {
        data.limit = 20;
        sdk.getMessages(data, function (err, resp) {
            if (err) {
                logger.error("Get messages error::::::", err)
                reject(err)
            }
            var messages = resp.messages;
            resolve(messages)
        });
    })
}

function chatHistoryParser(messages) {
    var parseChat = messages;
    var parsedMessage = "";
    var msgType = "";
    var count = parseChat.length;
    for (i = 0; i < count; i++) {
        var temp = parseChat[i].components[0].data.text;
        var timeStamp = convertToESTTimeZone(parseChat[i].createdOn);
        msgType = parseChat[i].type;
        if (msgType == "incoming") {
            msgType = timeStamp + " User says";
        } else {
            msgType = timeStamp + " Bot says";
        }
        if (!temp.includes("template")) {
            parsedMessage = parsedMessage + msgType + " : " + temp + "\n";
        } else {
            var temp1 = JSON.parse(parseChat[i].components[0].data.text);
            parsedMessage = parsedMessage + msgType + " : " + temp1.payload.text + "\n";
        }
    }
    return parsedMessage;
}

/**
 * Add chat history as a comment to the HR case ticket
 * @param {*} data 
 */
function addChatHistoryAsComment(data) {
    logger.info('<---- Inside function addChatHistoryAsComment ---->');
    if (data.context.session.BotUserSession.escalationLob === 'HR') {
        logger.info('<---- Inside if data.context.session.BotUserSession.escalationLob === HR ---->');
        getChatHistory(data).then(function (messages) {
            if (messages.length && data.context.session.BotUserSession.addHistoryCommentPayload) {
                var parsedMessages = chatHistoryParser(messages);

                var {
                    url,
                    sa_authorization,
                    service_host,
                    integration_service,
                    authorization,
                    body
                } = data.context.session.BotUserSession.addHistoryCommentPayload;

                body.body = parsedMessages;

                var options = {
                    url: url,
                    method: 'POST',
                    body: body,
                    headers: {
                        'sa-authorization': sa_authorization,
                        'service-host': service_host,
                        'integration-service': integration_service,
                        'Content-Type': 'application/json',
                        'authorization': authorization
                    },
                    json: true,
                }

                request(options, (err, res, body) => {
                    if (err) {
                        logger.error("Error while adding history as comment to HR ticket");
                        logger.error(err);
                    } else {
                        logger.info("History added as comment to the HR ticket");
                    }
                })
            }
        }).catch(function (err) {
            logger.error('Error while getting chat history for adding as comment');
            logger.error(err);
        });
    } else {
        logger.info('Else block of - data.context.session.BotUserSession.escalationLob === HR');
    }
}

//Function written by Kore to add an attachment to an incident. Called in OpenTicket.
//Modified to be callable from a Service Node (route in routes.js) rather than a webhook (although Kore never actually implemented the webhook response part)
function attachToIncident(req) {
    let fileUrl = req.body.fileUrl;
    let auth = req.body.auth;
    let type = req.body.type;
    let id = req.body.id;
    let fileName = req.body.fileName;

    return downloadFile(fileUrl)
        .then((fileBuffer) => {
            logger.info("File Downloaded Successfully")
            var options = {
                'method': 'POST',
                'url': conf.servicenow.host + '/api/now/attachment/upload',
                'headers': {
                    'Accept': 'application/json',
                    'Content-Type': 'multipart/form-data',
                    'Authorization': auth
                },
                formData: {
                    'table_name': type,
                    'table_sys_id': id,
                    'uploadFile': {
                        'value': fileBuffer,
                        'options': {
                            'filename': fileName,
                            'contentType': null
                        }
                    }
                }
            }
            request(options, (err, res, body) => {
                if (err) {
                    logger.info("error while uploading file")
                } else {
                    logger.info("File Uploaded Successfully")
                }
                logger.info(res.body)
                return res;
            })
        }).catch((err) => {
            let res = {
                "statusCode": 413,
                "body": "file is greater than 1 MB"
            }
            logger.info("========\n", err, "\n===============")
            return res;
        })
}

/*===================BSMH Functions==========================================================*/

//Returns the KB article matching user message (or a dummy with message as the id), or null if none
function checkArticles(message, articles) {
    var article;
    for (i = 0; i < articles.length; i++) {
        article = articles[i];
        if (message && (message === article.id || message === article.label)) {
            return article;
        }
    }
    if (message && (message.toLowerCase() === "show more articles" || message.toLowerCase() === "need additional assistance finding something?")) {
        article = {
            'id': message
        }
        return article;
    }
    return null;
}

//Trigger searchKnowledge dialogue in ITAssist with searchQuery as the search term
function searchKnowledgeFromBotkit(searchQuery, data, cb) {
    data.message = "SearchKnowledge"
    data.metaInfo = {
        'nlMeta': {
            'intent': 'SearchKnowledge',
            'isRefresh': true,
            'childBotName': conf.childBotNameIT,
            'entities': {
                'AskArticleName': searchQuery
            }
        }
    };
    return sdk.sendBotMessage(data, cb);
}

//Send start over message to user. Must be passed dataStore from SnowChatNew, which is where the bot variables are stored.
//BSMH STRYSTRY0013736 Faith RSFH Project: Update start over menu in Botkit - Added 'data' reference to getStartOverMessage function call
function sendStartOverMessage(data, dataStore){
    return sdk.sendBotMessage(data, () => {
        var msg = getStartOverMessage(data, dataStore);
        var overrideMessagePayload = {
            body: JSON.stringify(msg),
            isTemplate: true
        };
        data.overrideMessagePayload = overrideMessagePayload;
        return sdk.sendUserMessage(data);
    });
}

/*Finds start over message in dataStore (should be passed the variable dataStore from SnowChatNew)
Catch block returns the config start over message if start over message can't be found. This should not show up in production, 
but is convenient for development, as if you restart the botkit, onUserMessage can finish before dataStore has been updated.*/

//BSMH STRYSTRY0013736 Faith RSFH Project: Update start over menu in Botkit - Added 'data' reference and if statement checking for RSFH status passed from OnConnect. Changed Start over message for RSFH users.
function getStartOverMessage(data, dataStore){
    if (data.context.session.BotUserSession.RSFHUser == true){
        return conf.startoverConfig.rsfh_message;
    } else {
        return conf.startoverConfig.message;
    }
}

module.exports.convertToESTTimeZone = convertToESTTimeZone;
module.exports.clearRedisData = clearRedisData;
module.exports.downloadFile = downloadFile;
module.exports.getChatHistory = getChatHistory;
module.exports.chatHistoryParser = chatHistoryParser;
module.exports.addChatHistoryAsComment = addChatHistoryAsComment;
module.exports.attachToIncident = attachToIncident;
module.exports.checkArticles = checkArticles;
module.exports.searchKnowledgeFromBotkit = searchKnowledgeFromBotkit;
module.exports.sendStartOverMessage = sendStartOverMessage;
