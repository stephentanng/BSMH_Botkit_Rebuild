var config = require('./config.json');
var botId = Object.keys(config.credentials);
var botName = Object.keys(config.credentials);
/*var botId = "st-94d82f8b-fdeb-563c-9fb5-7c806b30a921";
var botName = "Universal Bot_XO11";*/
var sdk = require("./lib/sdk");
var request = require('request');
var Promise = require('bluebird');
var request = Promise.promisify(request);
var VA = require('./VAIntegrationHelper.js');
var _ = require('lodash');
var debug = require('debug')('Agent');
var redisOperations = require('./redisOperations.js');
var redis = require('./lib/RedisClient.js').createClient(config.redis);
var welcomeMessages = config.servicenow.welcomeMessages;
var FetchStream = require("fetch").FetchStream;
const { json } = require('body-parser');
let logs = require("./logger");
const logger = logs.LOG;
const snowHelp = require("./SnowHelper.js");
//variable storage stuff
var botVariables = {};
var dataStore = require('./dataStore.js').getInst();
var first = true;
var langArr = require('./config.json').languages;
//Random letters that no live agent will presumably type, for checking agent availability.
const AGENT_AVAILABILITY_CODE = config.servicenow.agentAvailabilityCode;

function gethistory(req, res) {
    var userId = req.query.userId;
    return redisOperations.getRedisData("data:" + userId)
        .then(function (data) {
            logger.info("Function get history called", userId, req);
            res.setHeader("Cache-Control", "no-cache, no-store, must-revalidate");
            res.setHeader("Pragma", "no-cache");
            res.setHeader("Expires", "0");

            if (data) {
                logger.info('HISTORY DATA :::::::::', JSON.stringify(data))
                data.limit = 20;
                data.userId = userId;
                return sdk.getMessages(data, function (err, resp) {
                    if (err) {
                        res.status(400);
                        return res.json(err);
                    }
                    var messages = resp.messages;
                    logger.info('messages DATA :::::::::', JSON.stringify(messages))
                    res.status(200);
                    return res.json(messages);
                });
            } else {
                logger.info('NO HISTORY DATA =========== ')
                var error = {
                    msg: "Invalid user",
                    code: 401
                };
                res.status(401);
                return res.json(error);
            }
        })
}

/*Recieves message from ServiceNow Virtual Agent and sends it to the user*/
function sendMessagetoBotUser(req, res) {
    //Events recieved in VA.checkAgentAvailability, only when checking if agents are available prior to transfer
    if (req.body && req.body.body && req.body.body[0].value === AGENT_AVAILABILITY_CODE + "true") {
        VA.VAEventEmitter.emit('agentAvailable:' + req.body.userId, true);
        return;
    } else if (req.body && req.body.body && req.body.body[0].value === AGENT_AVAILABILITY_CODE + "false") {
        VA.VAEventEmitter.emit('agentAvailable:' + req.body.userId, false);
        return;
    }
    if (req.body && req.body.userId) {
        redisOperations.getRedisData("data:" + req.body.userId).then(function (data) {
            if (data && req.body.body) {
                for (i = 0; i < req.body.body.length; i++) {
                    var message = VA.recieveMessage(req.body.body[i]);
                    if (message.payload.text) {
                        data.overrideMessagePayload = {
                            body: JSON.stringify(message),
                            isTemplate: true
                        }
                        sdk.sendUserMessage(data, function (err, done) {
                            logger.info("sendUserMessage", data.message);
                        }).catch(function (e) {
                            logger.error(e);
                            snowHelp.clearRedisData(req.body.userId);
                        });
                    }
                }
                //Agent has ended the chat. Show start over message.
                if (req.body.completed === true  || req.body.takeControl === true) {
                    //Tag if no agents were available during open queue times
                    for (i = 0; i < req.body.body.length; i++) {
                        if (req.body.body[i].value && (req.body.body[i].value === 'There are no agents available at the moment.  Please try again later.')){
                            let tagName;
                            if (req.body.message && req.body.message.text && (req.body.message.text === 'Live Agent Support Info')){
                                tagName = "NoAvailableAgentsIT";
                            } else if (req.body.message && req.body.message.text && (req.body.message.text === 'Live Agent Support HR')){
                                tagName = "NoAvailableAgentsHR";
                            } else {
                                tagName = "NoAvailableAgentsError";
                            }
                            data.metaTags = {
                                "messageMetaTags": [
                                     {
                                        "name": tagName,
                                         "value": 1
                                     }
                                ]
                            };
                        }
                    }
                    data.message = null;
                    snowHelp.addChatHistoryAsComment(data);
                    sdk.clearAgentSession(data);
                    snowHelp.clearRedisData(req.body.userId);
                    data.context.session.BotUserSession.source = 'Agent Transfer';
                    data.context.session.BotUserSession.agentEndChat = 'Yes';
                    data.context.session.BotUserSession.itsm_EscalateCaseticketNumber = undefined;
                    snowHelp.sendStartOverMessage(data, dataStore);
                }
            }
        });
    }
    return;
}

/*
 * onBotMessage event handler
 */
function onBotMessage(requestId, data, cb) {
    console.log(data.message);
    debug("Bot Message Data", data);
    var visitorId = data.context.session.UserContext._id;
    if (!data.message) {
        logger.info(`On Bot message ::::::> User Id : ${data.context.session.UserContext._id} skip message '${data.message}'`);
        return sdk.skipUserMessage(data);
    }
    if (data.context && data.context.intent && data.context.intent == 'Intent Not Identified') {
        var lastMsg = ' '
        if (data.context.session.BotUserSession.lastMessage.messagePayload && data.context.session.BotUserSession.lastMessage.messagePayload.message && data.context.session.BotUserSession.lastMessage.messagePayload.message.body)
            lastMsg = data.context.session.BotUserSession.lastMessage.messagePayload.message.body;
        data.metaInfo = {
            'nlMeta': {
                'intent': 'SearchKnowledge',
                'noPause': true,
                'childBotName': config.childBotNameIT,
                'entities': {
                    'AskArticleName': lastMsg
                }
            }
        }
        logger.info('in intent not identified==============', lastMsg)
        // sdk.sendBotMessage(data);
        data.context.session.BotUserSession.fromKb = true;
        sdk.sendBotMessage(data, function () {
            logger.info('triggered intent')
        })
    } else {
        var entryFromRedis = redisOperations.getRedisData("user:" + visitorId)
            .then(function (result) {
                if (result) {
                    //logger.info("entryFromRedis **** ",result)

                    if (data.message.length === 0 || data.message === '') {
                        return;
                    }
                    var message_tone = _.get(data, 'context.dialog_tone');
                    if (message_tone && message_tone.length > 0) {
                        var angry = _.filter(message_tone, {
                            tone_name: 'angry'
                        });
                        if (angry.length) {
                            angry = angry[0];
                            if (angry.level >= 2) {
                                connectToAgent(requestId, data);
                            } else {
                                logger.info("sendUserMessage : from onBotMessage1")
                                sdk.sendUserMessage(data, cb);
                            }
                        } else {
                            logger.info("sendUserMessage : from onBotMessage2")
                            sdk.sendUserMessage(data, cb);
                        }
                    } else if (!entry) {
                        logger.info("sendUserMessage : from onBotMessage3")
                        sdk.sendUserMessage(data, cb);
                    }
                } else {
                    logger.info("sendUserMessage : from onBotMessage4")
                    //welcome message button template changes for xo 11 universal bot
                    function getCustomData(){
                        if (data.context.session.UserContext.customData 
                        && data.context.session.UserContext.customData.user_info 
                        && data.context.session.UserContext.customData.user_info.user_name) {
                        data.context.session.BotUserSession.createdBy = data.context.session.UserContext.customData.user_info.user_name;
                        data.context.session.BotUserSession.userId = data.context.session.UserContext.customData.user_info.user_id;
                        data.context.session.BotUserSession.empId = data.context.session.UserContext.customData.user_info.empId;
                        data.context.session.BotUserSession.userDisplayName = data.context.session.UserContext.customData.user_info.user_display_name;
                        data.context.session.BotUserSession.company = data.context.session.UserContext.customData.user_info.company;
                    } else {
                        // static fallbacks
                        data.context.session.BotUserSession.userDisplayName="Sruthi";
                        data.context.session.BotUserSession.company="3500 Roper St. Francis Healthcare";
                        data.context.session.BotUserSession.createdBy = "TANS0005";
                        data.context.session.BotUserSession.userId = "dc4d8c9787ef4e18c4364047cebb356e";
                        data.context.empId = data.context.empId || "NA";
                    };
                    }
                    function getUserType(){
                        var company = data.context.session.BotUserSession.company;
                        if (company === "3500 Roper St. Francis Healthcare"){
                            return "RSFH";
                        } else {
                            return "BSMH";
                        }
                    }
                    getCustomData();
                    if (getUserType() === "RSFH" && data.message=="How can I help you?"){
                        var name=data.context.session.BotUserSession.userDisplayName;
                        var company = data.context.session.BotUserSession.company;
                        var message = {
                            "type": "template",
                            "payload": {
                                "template_type": "button",
                                "text": `Hi ${name.split(" ")[0]}!\n\nI'm Faith, your virtual assistant at ${company}. I can help with the following items, or you can use the chat box to ask me about something else.`,
                                "subText": "Button Template Description",
                                "buttons": [
                                    {
                                        "type": "postback",
                                        "title": "2026 Annual Benefits Enrollment",
                                        "payload": "Display kb article"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Find Answers",
                                        "payload": "Search Knowledge"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Something is Broken",
                                        "payload": "create incident error"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Create HR Request",
                                        "payload": "Create request"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Show open requests or incidents",
                                        "payload": "Show open tickets"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "My Current Benefits",
                                        "payload": "View Benefits"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "My Time Off",
                                        "payload": "View Time Off Balance"
                                    }
                                ]
                            }
                        }
                        return sdk.sendBotMessage(data, () => {
                                var overrideMessagePayload = {
                                    body: JSON.stringify(message),
                                    isTemplate: true
                                };
                                data.overrideMessagePayload = overrideMessagePayload;
                                return sdk.sendUserMessage(data);
                        });
                    }
                    if(getUserType() === "BSMH" && data.message=="How can I help you?"){
                        var name=data.context.session.BotUserSession.userDisplayName;
                        var company = data.context.session.BotUserSession.company;
                        var message = {
                            "type": "template",
                            "payload": {
                                "template_type": "button",
                                "text": `Hi ${name.split(" ")[0]}!\n\nI'm Faith, your virtual assistant at ${company}. I can help with the following items, or you can use the chat box to ask me about something else.`,
                                "subText": "Button Template Description",
                                "buttons": [
                                    {
                                        "type": "postback",
                                        "title": "2026 Annual Benefits Enrollment",
                                        "payload": "Display kb article"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Find Answers",
                                        "payload": "Search Knowledge"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Something is Broken",
                                        "payload": "create incident error"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Create HR Request",
                                        "payload": "Create request"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "Show open requests or incidents",
                                        "payload": "Show open tickets"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "My Current Benefits",
                                        "payload": "View Benefits"
                                    },
                                    {
                                        "type": "postback",
                                        "title": "My Time Off",
                                        "payload": "View Time Off Balance"
                                    }
                                ]
                            }
                        }
                        return sdk.sendBotMessage(data, () => {
                                var overrideMessagePayload = {
                                    body: JSON.stringify(message),
                                    isTemplate: true
                                };
                                data.overrideMessagePayload = overrideMessagePayload;
                                return sdk.sendUserMessage(data);
                        });
                }
                else {
                    return sdk.sendUserMessage(data, cb);
                }
                }
            })
    }
}

/*
 * OnUserMessage event handler
 */
function onUserMessage(requestId, data, cb) {
    //sdk.clearAgentSession(data);
    var databackup = data;
    var data = data.toJSON();
    var visitorId = data.context.session.UserContext._id;
    if (data.message == undefined) {
        data.context.session.BotUserSession.itsm_EscalateCaseticketNumber = undefined
    }
    logger.info("Visitor ID : ", visitorId, data.message);
    //console.log(data.context);

    //Check message against Knowledge base results | go to DisplayArticleFromBotkit if a match is found.
    if (data.context.session.UserSession.articles) {
        let article = snowHelp.checkArticles(data.channel.body, data.context.session.UserSession.articles);
        if (article) {
            data.message = "DisplayArticleFromBotkit";
            data.metaInfo = {
                'nlMeta': {
                    'intent': 'DisplayArticleFromBotkit',
                    'isRefresh': true,
                    'childBotName': config.childBotNameIT,
                    'entities': {
                        'articlesList': article.id
                    }
                }
            };
            return sdk.sendBotMessage(data, cb);
        }
    }

    var entryFromRedis = redisOperations.getRedisData("user:" + visitorId)
        .then(function (entry) {
            if (entry) {
                                    console.log("In this function")
                if (data.message && (data.message.trim().toLowerCase() == "stop chat" || data.message.trim().toLowerCase() == "start over" || data.message.trim().toLowerCase() == "quit" || data.message.trim().toLowerCase() == "stop" || data.message.trim().toLowerCase() == "discard" || data.message.trim().toLowerCase() == "how can i help you?")) {
                    entry.messageLength = 0;
                    sdk.clearAgentSession(data);
                    data.message = 'Ok, the conversation with the Agent has been stopped.';
                    logger.info("sendUserMessage : conversation stopped")
                    sdk.sendUserMessage(data, function () {
                        data.context.session.BotUserSession.source = 'Agent Transfer';
                        data.context.session.BotUserSession.userStopChat = 'Yes';
                        logger.info('Source >>>>>> ', data.context.session.BotUserSession.source);
                        snowHelp.addChatHistoryAsComment(data);

                        data.message = 'start over';
                        return sdk.sendBotMessage(data);
                    });

                    return VA.sendMessageFromBotkit(data, "END_CONVERSATION")
                        .then(function (res) {
                            snowHelp.clearRedisData(visitorId);
                            snowHelp.clearRedisData(entry.group);
                        })
                        .catch(function (e) {
                            console.error(e);
                            snowHelp.clearRedisData(visitorId);
                            logger.info("sendBotMessage : error in sending mesage to agent")
                            return sdk.sendBotMessage(data, cb);
                        });
                }
                //route to live agent
                else {
                    logger.info('\n\nsending in live agent queue ==============')
                    var group = entry.group;
                    redisOperations.updateRedisWithData(group, data).then(function () {
                        redisOperations.setTtl(group, 'data');
                    });

                    redisOperations.updateRedisWithData(visitorId, data).then(function () {
                        redisOperations.setTtl(visitorId, 'data');
                    });

                    redisOperations.updateRedisWithEntry(visitorId, group, entry).then(function () {
                        redisOperations.setTtl(visitorId, 'user');
                    });

                    return VA.sendMessageFromBotkit(data)
                        .catch(function (e) {
                            console.error(e);
                            snowHelp.clearRedisData(visitorId);
                            logger.info("sendBotMessage : error in sending message to agent")
                            return sdk.sendBotMessage(data, cb);
                        });
                }
            
            //Start over message
            } else if (data.message && config.startoverConfig.words.includes(data.message.toLowerCase())) {
                console.log(`On User message ::::::> User Id : ${data.context.session.UserContext._id} :: Got stop word from user ${data.message}`);
                data.metaInfo.nlMeta = {};
                data.metaInfo.nlMeta.isRefresh = true;
                //Tag message used to reach CreateIncident if they select the 'start over' button, excluding "create incident" 
                if (data.message === config.startoverConfig.WarnCreateIncident && data.context.session.BotUserSession.WarnCreateIncidentMessage && data.context.session.BotUserSession.WarnCreateIncidentMessage.toLowerCase() !== "create incident"){
                    data.metaTags = {
                        "messageMetaTags": [
                            {
                                "name": "WarnCreateIncident",
                                "value": data.context.session.BotUserSession.WarnCreateIncidentMessage
                            }
                        ]
                    }
                }
                return snowHelp.sendStartOverMessage(data, dataStore);
            //See searchKnowledgeDirectMessage() function in the bot functions. The next if statement watches for this template
            } else if (data.message && data.message.includes("searchKnowledgeFromBotkit")){
                return snowHelp.searchKnowledgeFromBotkit(data.message.split("searchKnowledgeFromBotkit")[1], data, cb);
            } else {
                logger.info("sendBotMessage : bot responding directly - visitor entry not found");
                return sdk.sendBotMessage(data, cb);
            }
        });
}

// =============== AGENT TRANSFER HOOK ===============
function onAgentTransfer(requestId, data, callback) {
    logger.info("Connected to agent...\n", JSON.stringify(data));
    logger.info('\n\nstartTime - ', new Date().toISOString());

    snowHelp.getChatHistory(data).then(function (messages) {
        //Set the body for the Virtual Agent API call
        var name = '';
        try {
            name = data.context.session.UserContext.customData.user_info.user_display_name;
        } catch (err) {
            name = "Guest";
        }
        let parsedChatHistory = VA.parseChatHistory(messages, name, data);
        data.parsedChatHistory = parsedChatHistory;

        //Kore stuff, update the redis
        var visitorId = data.context.session.UserContext._id;
        data.context.session.BotUserSession.userAgentStartTime = new Date().toISOString();
        redisOperations.updateRedisWithData(visitorId, data).then(function () {
            redisOperations.setTtl(visitorId, 'data');
        });
        sdk.extendRequestId(data);
        var email = '';
        try {
            email = data.context.session.UserContext.customData.user_info.user_display_name;
            // empId = data.context.session.UserContext.customData.user_info.empId;
        } catch (err) {
            email = "unauthenticated user";
        }

        //Connect to VirtualAgent
        VA.sendMessageFromBotkit(data, "START_CONVERSATION", parsedChatHistory).then(function (VAResponse) {
            var entry = {
                visitorId: visitorId,
                messageLength: 0
            };
            //Botkit messages removed as per instruction
            //data.message = welcomeMessages[0];
            //sdk.sendUserMessage(data, callback);
            redisOperations.updateRedisWithData(visitorId, data).then(function () {
                redisOperations.setTtl(visitorId, 'data');
            });
            redisOperations.updateRedisWithEntry(visitorId, entry).then(function () {
                redisOperations.setTtl(visitorId, 'user');
            });
        }).catch(function (err) {
            console.log("Error in creating the chat queue : ", err);
            data.message = config.servicenow.customMessages.chatCreationFailure;
            sdk.sendUserMessage(data);
            sdk.clearAgentSession(data);
        });
    }).catch(function (err) {
        console.log("Error in getting chat history : ", err);
        data.message = config.servicenow.customMessages.chatCreationFailure;
        sdk.sendUserMessage(data);
        sdk.clearAgentSession(data);
    });
    return;
}

// =============== TICKET ATTACHMENT HOOK ===============
function onTicketAttachmentHook(requestId, data, callback) {
    var Host = data.context.session.UserSession.environmentHost;
    var TicketTable = 'incident';
    var ticketSysId = data.context.postCreateIncidentTicket.response.body.result.sys_id;
    var FileName = data.context.entities.TicketAttachment[0].fileName;
    var FileUrl = data.context.entities.TicketAttachment[0].url.fileUrl;
    callback(null, new sdk.AsyncResponse());
    // ========== Image upload to ServiceNow agent ==========
    var attachmentAPIPromise = new Promise(function (res, rej) {
        if (res) {
            var chunks = [];
            logger.info('got file link');
            var fetch = new FetchStream(FileUrl);
            fetch.on('data', function (chunk) { chunks.push(chunk); });
            fetch.on('end', function () { res(chunks); });
        }
        else { rej(err); }
    });
    attachmentAPIPromise.then(function (imageData) {
        // ------ REQUEST API TEST ---- WORKS!!! ------
        var reqOptions = {
            method: 'POST',
            url: Host + '/api/now/attachment/file',
            qs: {
                table_name: TicketTable,
                file_name: FileName,
                table_sys_id: ticketSysId
            },
            headers: {
                'cache-control': 'no-cache',
                'content-disposition': 'attachment; filename=' + FileName,
                'content-type': 'image/jpg',
                'authorization': config.servicenow.authorization
            },
            encoding: null,
            body: imageData
        };
        // ------ PASS RQUEST ------
        request(reqOptions, (error, res, body) => {
            if (error) {
                logger.info('ERROR DETECTED', error);
                res.json({ name: error });
            } else {
                logger.info('RES PASSED');
                res.status;
            }
        });
        sdk.respondToHook(data);
    });
}

module.exports = {
    botId: botId,
    botName: botName,
    on_user_message: function (requestId, data, callback) {
        fetchAllBotVariables(data);
        logger.info('ON_USER_MESSAGE :', data.message)
        onUserMessage(requestId, data, callback);
    },
    on_bot_message: function (requestId, data, callback) {
        fetchAllBotVariables(data);
        debug('on_bot_message');
        var UserSession = data.context.session.UserSession;
        if (UserSession.germanUsers === true) {
            var overrideMessagePayload = {
                body: "Sorry, I am not currently configured to work with people in your country of origin but we are working on getting you this service",
                isTemplate: false
            }
            data.overrideMessagePayload = overrideMessagePayload;
            logger.info("sendUserMessage : from onBotMessage german")
            return sdk.sendUserMessage(data);
        }
        onBotMessage(requestId, data, callback);
    },
    on_agent_transfer: function (requestId, data, callback) {
        fetchAllBotVariables(data);
        logger.info("\n\nmodule exports on_agent_transfer\n\n");
        debug('on_webhook');
        onAgentTransfer(requestId, data, callback);
    },
    on_webhook: function (requestId, data, componentName, callback) {
        //Currently no webhook nodes in the bot
    },
    on_variable_update: function(requestId, data, callback) {
        var event = data.eventType;
        if (first || event == "bot_import" || event == "variable_import" || event == "sdk_subscription" || event == "language_enabled") {
            // fetch BotVariables List based on language specific when there is event subscription/bulkimport
            sdk.fetchBotVariable(data, langArr, function(err, response) {
                dataStore.saveAllVariables(response, langArr);
                first = false;
            });
        } else {
            var lang = data.language;
            //update Exixting BotVariables in Storage
            updateBotVariableInDataStore(botVariables, data, event, lang);
        }
    },
    gethistory: gethistory,
    sendMessagetoBotUser: sendMessagetoBotUser,
};

function updateBotVariableInDataStore(botVariables, data, event, lang) {
    var variable = data.variable;
    if (event === "variable_create") {
        //update storage with newly created variable
        for (var i = 0; i < langArr.length; i++) {
            dataStore.addVariable(variable, i);
        }
    } else if (event == "variable_update") {
        //update storage with updated variable
        var index = langArr.indexOf(lang);
        if (index > -1) {
            dataStore.updateVariable(variable, langArr, index);
        }
    } else if (event == "variable_delete") {
        //delete variable from storage
        dataStore.deleteVariable(variable, langArr);
    }
}

//Kore function to grab bot variables on startup
function fetchAllBotVariables(data) {
    if (first) {
        sdk.fetchBotVariable(data, langArr, function(err, response) {
            first = false;
            dataStore.saveAllVariables(response, langArr);
        });
    }
}