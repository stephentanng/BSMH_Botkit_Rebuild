var config = require('./config.json');
var botId = Object.keys(config.credentials);
var botName = Object.keys(config.credentials);
var sdk = require("./lib/sdk");
var Promise = require('bluebird');
var request = require('request-promise');
var template = require('url-template');
const { json } = require('body-parser');
let logs = require("./logger");
const logger = logs.LOG;
function autoParse(body, response, resolveWithFullResponse) {
    if (response.headers['content-type'] === 'application/json') {
        return {
            "headers": response.headers,
            "body": JSON.parse(body)
        }
    } else {
        return {
            "headers": response.headers,
            "body": body
        }
    }
}

function createChatQueueEntry(data, queue) {
    logger.info("Chat message::::", JSON.stringify(data));
    var authorization = config.servicenow.authorization;
   // var userId = config.servicenow.userId;
    var queueId = config.servicenow.queueId; //DB Actual queue
    var baseUrl = config.servicenow.host + "/api/now"; //DB Actual base url
    logger.info("Langugae set in API:", queue);
    queueId = queue;
    var url = baseUrl + "/connect/support/queues/" + queueId + "/sessions";
    logger.info("URL:---", url);
    var options = {
        method: 'POST',
        uri: url,
        body: data,
        json: true,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Authorization': authorization,
            'Accept': 'application/json'
        }
    };
    return request(options).then(function (res) {
        console.log(JSON.stringify(options.headers.Authorization));
        logger.info('connected to queue', JSON.stringify(res))
        return res;
    }).catch(function (err) {
        console.error('error in creating queue :');
        return err;
        // return err.error.result;
        return Promise.reject(err);
    });
}

//Send message with conversations api
function sendMessage(data, group) {
    var authorization = config.servicenow.authorization;
    var userId = config.servicenow.userId;
    var queueId = config.servicenow.queueId; //DB Actual queue
    var baseUrl = config.servicenow.host + "/api/now"; //DB Actual base url
    var url = baseUrl + "/connect/conversations/" + group + "/messages";
    var options = {
        method: 'POST',
        uri: url,
        body: data,
        json: true,
        headers: {
            'content-type': 'application/json',  // Set automatically
            'Authorization': authorization,
            'Accept': 'application/json'
        }
    };
    return request(options).then(function (res) {
        logger.info("response in SNOW CHAT API", res);
        return res;
    })
        .catch(function (err) {
            logger.error("ERROR in Service Now::::", err);
            return Promise.reject(err);
        });
}

module.exports.createChatQueueEntry = createChatQueueEntry;
module.exports.sendMessage = sendMessage;
