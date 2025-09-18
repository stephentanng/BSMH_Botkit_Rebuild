var config = require('./config.json');
var request = require('request-promise');
let logs = require("./logger");
const redisOperations = require("./redisOperations");
const { clearRedisData } = require('./SnowHelper');
const logger = logs.LOG;
const events = require('events');
const EventEmitter = require('events');
const VAEventEmitter = new EventEmitter();
//(POST) route to the Virtual Agent API
const VA_ROUTE = config.servicenow.host + "/api/sn_va_as_service/bot/integration";
//Static token for message verification. VA should require this + OAuth
const STATIC_TOKEN = config.servicenow.staticToken;
//check_agent_availability should respond with a 408 if ServiceNow takes longer than the following (in ms) to respond
//Going to try 17 seconds as bot max is 20, so we can possibly try again
const AGENT_CHECKING_TIMEOUT = 17000;
//VA dialogue names follow
const CHECK_IT_QUEUE = "Check Agent Availability Info";
const CHECK_HR_QUEUE = "Check Agent Availability HR";
const TRANSFER_IT_QUEUE = "Live Agent Support Info";
const TRANSFER_HR_QUEUE = "Live Agent Support HR";

/* Integration for the ServiceNow virtual agent. Documentation at:
https://docs.servicenow.com/bundle/sandiego-application-development/page/integrate/inbound-rest/concept/bot-api.html
*/

/*For sending a message to the VA from the Botkit only. See below if coming from an API call
    Send message to the VA, currently the only actions to be set are: (null will send the message)
    START_CONVERSATION and END_CONVERSATION
    Authorizes using the token from the user OAuth provider, which must be stored in the Redis prior to agent transfer.
*/
function sendMessageFromBotkit(data, action = null, history = null) {
    let body = getBody(data);
    if (history) {
        body.history = history;
    }
    if (action === "START_CONVERSATION") {
        body.action = action;
        if (data.context.entities.AskHRorIT === "HR") {
            body.message.text = TRANSFER_HR_QUEUE
        } else if (data.context.entities.AskHRorIT === "IT") {
            body.message.text = TRANSFER_IT_QUEUE
        } else {
            console.error("HR or IT queue not set.")
            return;
        }
    } else if (action === "END_CONVERSATION") {
        body.action = action;
        body.message = "";
    }
    return getToken(data.context.session.UserContext._id).then(function (auth) {
        var options = {
            method: 'POST',
            uri: VA_ROUTE,
            body: body,
            json: true,
            headers: {
                'Authorization': auth,
                'Content-Type': 'application/json',  // Set automatically
                'Accept': 'application/json',
                'token': STATIC_TOKEN
            }
        };
        return request(options).then(function (res) {
            return res;
        }).catch(function (err) {
            console.error('Error in virtual agent :');
            console.error(JSON.stringify(err));
            return err;
        });
    }).catch(function (err) {
        console.error('Error in getting ServiceNow auth :');
        console.error(JSON.stringify(err));
        return err;
    });
}

// Parses Kore chat history into the format specified by the ServiceNow virtual agent.
//Includes an additional message in the history linking the agent to the created ticket.
function parseChatHistory(messages, user_name, data) {
    if (messages.length === 0) {
        history = {
            "isBotMessage": true,
            "type": "text",
            "displayName": "error",
            "value": "No Chat history found."
        };
    } else {
        var history = [];
        for (i = 0; i < messages.length; i++) {
            var temp = { "type": "text" };
            if (messages[i].type === "incoming") {
                temp.isBotMessage = false;
                temp.displayName = user_name;
            } else {
                temp.isBotMessage = true;
                temp.displayName = "Faith (Chatbot)";
            }
            temp.value = messages[i].components[0].data.text;
            if (temp.value.includes("template")) {
                temp.value = JSON.parse(temp.value).payload.text;
            }
            history.push(temp);
        }
    }
    //Below pushes link to ticket created by Faith
    if (data.context.entities.AskHRorIT === "HR") {
        let hrTicket = data.context.session.BotUserSession.itsm_EscalateCaseticketNumber;
        let ticket = {
            "type": "text",
            "isBotMessage": true,
            "displayName": "Faith (Chatbot)",
            "value": "Authenticated for ticket " + createHRLink(hrTicket)
        };
        history.push(ticket);
    } else if (data.context.session.BotUserSession.itsm_EscalateCaseticketNumber) {
        let ticket = {
            "type": "text",
            "isBotMessage": true,
            "displayName": "Faith (Chatbot)",
            "value": "Authenticated for ticket " + createITLink(data.context.session.BotUserSession.itsm_EscalateCaseticketNumber)
        };
        history.push(ticket);
    }
    return history;
}

function createHRLink(ticketNumber) {
    return config.servicenow.host + "/nav_to.do?uri=sn_hr_core_case.do?sysparm_query=number=" + ticketNumber;
}

function createITLink(ticketNumber) {
    return config.servicenow.host + "/nav_to.do?uri=incident.do?sysparm_query=number=" + ticketNumber;
}

// Parses kore data into the message field of a VA API call.
function parseMessage(data) {
    var message = {
        "text": data.message,
        "typed": true,
        "clientMessageId": data.requestId
    };
    return message;
}

// Parses kore data into the body of a VA API call. Commented lines indicate where other paramaters must be set.
function getBody(data) {
    var VABody = {
        //"action": Set in individual calls
        "botToBot": true,
        "clientSessionId": data.context.session.BotUserSession.conversationSessionId,
        //"clientVariables": Not currently using these
        //"contextVariables:" Not currently using these
        "emailId": data.context.session.UserContext.customData.user_info.email,
        //"history": Only set in START_CONVERSATION sendMessage
        "message": parseMessage(data),
        "requestId": data.requestId,
        "silentMessage": false,
        //"timestamp": Default should be fine
        //"timezone": Defaults to EST now. Not sure it matters.
        "userId": data.context.session.UserContext._id
    };
    return VABody;
}

/*Parse message recieved from the Virtual agent into a Kore message
    Recieved should be an individual message from the response body 
    (VA may send multiple messages in a single request)*/
function recieveMessage(recieved) {
    var message = {
        "type": "template",
        "payload": {
            "template_type": "live_agent",
        }
    }
    if (recieved.value) {
        //File link
        if (recieved.value.action) {
            message.payload.text = recieved.value.action;
        } else {
            message.payload.text = recieved.value;
        }
    } else if (recieved.message) {
        message.payload.text = recieved.message;
    }
    return message;
}

//Retrieve promise containing user's OAuth token from the Redis.
async function getToken(id) {
    return await redisOperations.getAuthInRedis(id);
}

/*Store user's OAuth token in the redis.
    To be deleted upon completion of agent transfer. See clearRedisData() in SnowHelper.js
    Body must contain visitorId or will send a 400 (should be impossible, I think)
    401 will be returned if no Auth is sent (should be impossible?)*/
function storeToken(req) {
    return new Promise((resolve, reject) => {
        if (req.headers.authorization && req.body.visitorId) {
            resolve(redisOperations.storeAuthInRedis(req.body.visitorId, req.headers.authorization).then(function () {
                redisOperations.setTtl(req.body.visitorId, 'token');
            }));
        } else if (req.body.visitorId){
            reject({
                "status": 401,
                "reason": "Authorization not found."
            });
        } else {
            reject({
                "status": 400,
                "reason": "visitorId not found. Should be sent in body."
            });
        }
    })
}

/*For sending message to VA through an API call instead of from the botkit
    Send message to the VA, currently the only actions to be set are: (null will send the message)
    START_CONVERSATION and END_CONVERSATION
    Auth must be provided normally in this case (no calls to Redis)
    Body should be created with manualBody */
function sendMessageFromRoutes(body, auth, action = null) {
    if (action) {
        body.action = action;
    }
    let options = {
        method: 'POST',
        uri: VA_ROUTE,
        body: body,
        json: true,
        authorization: auth,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Authorization': auth,
            'Accept': 'application/json',
            'token': STATIC_TOKEN
        }
    };
    return request(options).then(function (res) {
        return res;
    }).catch(function (err) {
        //console.error('Error in virtual agent :');
        //console.error(JSON.stringify(err));
        throw err;
    });
}

/*Get VA call body from parameters, rather than parsing the data object.
    For use when calling from a route rather than the botkit */
function manualBody(requestId, clientSessionId, userId, emailId, message, history = null) {
    let requestBody = {
        "requestId": requestId, //data.context.session.UserContext._id,
        "clientSessionId": clientSessionId, //data.context.session.BotUserSession.conversationSessionId,
        "userId": userId,//data.context.session.UserContext._id
        "emailId": emailId, //context.session.UserContext.customData.user_info.email
        "silentMessage": false,
        "botToBot": true,
        "message": message
    };
    if (history) {
        body.history = history;
    }
    return requestBody;
}

/*Function for checking agent availability prior to transferring.
It asks virtual agent for agent availability. Conversation should be ended by virtual agent, though this will end it in error cases.
VA API is asynchronous, so the actual result is sent to sendMessageToBotUser in SnowChatNew 
Request body should contain params for manualBody (see above) as well as:
queue: either 'HR' or 'IT'
Custom errors are: (anything else should be from ServiceNow)
400 invalid queue, 408 timeout ServiceNow took longer than 20 seconds to respond
Ideally returns a promise with body {agentsAvailable: yes/no} Using yes/no instead of true/false
to avoid any weirdness checking falsy values in the bot*/
function checkAgentAvailability(req) {
    let messageText;
    if (req.body.queue === 'HR') {
        messageText = CHECK_HR_QUEUE;
    } else if (req.body.queue === 'IT') {
        messageText = CHECK_IT_QUEUE;
    } else {
        throw new Error({
            "statusCode": "400",
            "reason": "Invalid queue. Should be HR or IT"
        });
    }
    let message = {
        "text": messageText,
        "typed": true
    }
    let body = manualBody(req.body.requestId, req.body.clientSessionId, req.body.userId, req.body.emailId, message);
    return sendMessageFromRoutes(body, req.headers.authorization, "START_CONVERSATION").then(function (res) {
        return Promise.race([
            new Promise(function (resolve) {
                VAEventEmitter.on('agentAvailable:' + req.body.userId, (isAvailable) => {
                    if (isAvailable) {
                        resolve({ "agentsAvailable": "yes" });
                    } else {
                        resolve({ "agentsAvailable": "no" });
                    }
                });
            }),
            new Promise(function (resolve, reject) {
                setTimeout(function () { reject('timeout') }, AGENT_CHECKING_TIMEOUT);
            })
        ]).catch(function (err) {
            throw err;
        });
    }).catch(function (err) {
        message.text = "";
        return sendMessageFromRoutes(body, req.headers.authorization, "END_CONVERSATION").then(function (res) {
            return { "statusCode": 408, "body": { "error": "timeout" } };
        }).catch(function (err) {
            throw err;
        });
    });
}

module.exports.sendMessageFromBotkit = sendMessageFromBotkit;
module.exports.parseChatHistory = parseChatHistory;
module.exports.parseMessage = parseMessage;
module.exports.getBody = getBody;
module.exports.recieveMessage = recieveMessage;
module.exports.storeToken = storeToken;
module.exports.checkAgentAvailability = checkAgentAvailability;
module.exports.getToken = getToken;
module.exports.VAEventEmitter = VAEventEmitter;