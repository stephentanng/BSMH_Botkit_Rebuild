var sdk = require("../sdk");
var serviceHandler = require("./serviceHandler").serviceHandler;
var apiPrefix = require("../../config").app.apiPrefix;
var livechat = require("../../SnowChatNew.js")
var config = require("../../config.json");
var jwt = require('jsonwebtoken');
var bodyparser = require('body-parser');
var redisOperations = require('../../redisOperations.js');
let logs = require("../../logger");
const logger = logs.LOG;
const twilio = require('../../twilioIntegration.js');
const IAM = require('../../IAMIntegration.js');
const VA = require('../../VAIntegrationHelper.js');
const SnowHelper = require('../../SnowHelper.js');
var request = require('request-promise');

function loadroutes(app) {
    app.use(bodyparser.json());
    app.post(apiPrefix + '/sdk/bots/:botId/components/:componentId/:eventName', function (req, res) {
        var reqBody = req.body;
        var botId = req.params.botId;
        var componentId = req.params.componentId;
        var eventName = req.params.eventName;
        logger.info("Event from routes.js :- ", eventName);

        /* if(req && req.body && req.body.requestId){
            redisOperations.updateRedisById(req.body.requestId);
        } */
        serviceHandler(req, res, sdk.runComponentHandler(botId, componentId, eventName, reqBody));

    });
    app.post(apiPrefix + '/sdk/bots/:botId/:eventName', function (req, res) {
        var reqBody = req.body;
        var botId = req.params.botId;
        var eventName = req.params.eventName;
        //logger.info("Bot reqBody", JSON.stringify(req.body));
        logger.info("Event from routes.js :-- ", eventName);

        /* if(req && req.body && req.body.requestId){
            redisOperations.updateRedisById(req.body.requestId)
        } */

        serviceHandler(req, res, sdk.runComponentHandler(botId, 'default', eventName, reqBody));
    });
    app.get(apiPrefix + '/gethistory', livechat.gethistory);
    app.post(apiPrefix + '/api/users/sts', function (req, res) {
        var identity = req.body.identity;
        var clientId = config.credentials.appId//req.body.clientId;
        var clientSecret = config.credentials.apikey//req.body.clientSecret;
        var isAnonymous = req.body.isAnonymous || false;
        var aud = req.body.aud || "https://idproxy.kore.com/authorize";
        var fName = req.body.fName;
        var lName = req.body.lName;
        var options = {
            "iat": new Date().getTime(),
            "exp": new Date(new Date().getTime() + 24 * 60 * 60 * 1000).getTime(),
            "aud": aud,
            "iss": clientId,
            "sub": identity,
            "isAnonymous": isAnonymous
        }
        var headers = {};
        if (fName || lName) {
            headers.header = {
                "fName": fName,
                "lName": lName
            }
        }
        var token = jwt.sign(options, clientSecret, headers);
        res.header("Access-Control-Allow-Origin", "*");
        res.header("Access-Control-Allow-Headers", "Origin, X-Requested-With, Content-Type, Accept");
        res.header("Referrer-Policy", "origin-when-cross-origin, strict-origin-when-cross-origin");
        res.header("Content-Security-Policy", "default-src 'none'");
        res.send({ "jwt": token });
    });

    //Begin Virtual Agent routes. Details in VAIntegrationHelper and SnowChatNew
    //Route for the Virtual Agent to to send messages to the bot (in SnowChatNew)
    app.post(apiPrefix + '/sendToBotUser', function (req, res) {
        var reqBody = req.body;
        logger.info("IN sendToBotUser API", reqBody);
        livechat.sendMessagetoBotUser(req, res);
        res.send("FINISHED");

    });

    app.post(apiPrefix + '/check_agent_availability', function (req, res) {
        VA.checkAgentAvailability(req).then(resBody =>{
            if (resBody.status){
                res.status(resBody.status).send(resBody.body)
            } else {
                res.send(resBody);
            }
        }).catch(function (err) {
            if (err.statusCode){
                res.status(err.statusCode).send(err);
            } else {
                res.status(500).send(err);
            }
        });
    });

    //Route to upload an attachment to an IT incident from Faith
    app.post(apiPrefix + '/attach_file_to_incident' , function (req, res) {
        SnowHelper.attachToIncident(req).then(resBody =>{
            if (resBody.statusCode){
                res.status(resBody.statusCode).send(resBody);
            } else {
                res.send(resBody)
            }
        }).catch(function (err) {
            res.send(err);
        });
    })

    //Begin Twilio routes. Details in twilioIntegration.js ===========================================
    app.post(apiPrefix + '/send_sms', function (req, res) {
        twilio.send_sms(req).then(resBody =>{
            res.send(resBody);
        }).catch(function (err) {
            res.status(err.status).send(err);
        });
    });

    app.post(apiPrefix + '/send_verification_token', function (req, res) {
        twilio.send_verification_token(req).then(resBody =>{
            res.send(resBody);
        }).catch(function (err) {
            res.status(err.status).send(err);
        });
    });

    app.post(apiPrefix + '/check_verification_token', function (req, res) {
        twilio.check_verification_token(req).then(resBody =>{
            res.send(resBody);
        }).catch(function (err) {
            res.status(err.status).send(err);
        });
    });
    //End Twilio routes. =============================================================================
    //Begin IAM routes. =============================================================================V
    app.get(apiPrefix + '/get_IAM_token', function (req, res) {
        IAM.get_token().then(resBody =>{
            if (resBody.statusCode){
                res.status(resBody.statusCode).send(resBody);
            } else {
                res.send(resBody);
            }
        }).catch(function (err) {
            res.status(err.statusCode).send(err);
        });
    });

    app.post(apiPrefix + '/validate_IAM_user', function (req, res) {
        IAM.validate_user(req).then(resBody =>{
            if (resBody.statusCode){
                res.status(resBody.statusCode).send(resBody);
            } else {
                res.send(resBody);
            }
        }).catch(function (err) {
            res.status(err.statusCode).send(err);
        });
    });

    app.post(apiPrefix + '/unlock_IAM_user', function (req, res) {
        IAM.unlock_account(req).then(resBody =>{
            if (resBody.statusCode){
                res.status(resBody.statusCode).send(resBody);
            } else {
                res.send(resBody);
            }
        }).catch(function (err) {
            res.status(err.statusCode).send(err);
        });
    });

    app.post(apiPrefix + '/reset_IAM_password', function (req, res) {
        IAM.reset_password(req).then(resBody =>{
            if (resBody.statusCode){
                res.status(resBody.statusCode).send(resBody);
            } else {
                res.send(resBody);
            }
        }).catch(function (err) {
            res.status(err.statusCode).send(err);
        });
    });
    //END IAM routes =======================================================================
    //TODO rename this. Route for storing OAuth token in redis for agent transfer.
    app.post(apiPrefix + '/store_snow_auth', function (req, res) {
        VA.storeToken(req).then(resBody =>{
            res.sendStatus(200);
        }).catch(function (err) {
            res.status(err.status).send(err);
        });
    });

}


module.exports = {
    load: loadroutes
};




// var sdk = require("../sdk");
// var serviceHandler = require("./serviceHandler").serviceHandler;
// var apiPrefix = require("../../config.json").app.apiPrefix;
// var livechat = require("../../LiveChat.js");

// function loadroutes(app) {
//     app.post(apiPrefix + '/sdk/bots/:botId/components/:componentId/:eventName', function (req, res) {
//         var reqBody = req.body;
//         var botId = req.params.botId;
//         var componentId = req.params.componentId;
//         var eventName = req.params.eventName;

//         serviceHandler(req, res, sdk.runComponentHandler(botId, componentId, eventName, reqBody));
//     });
//     app.post(apiPrefix + '/sdk/bots/:botId/:eventName', function (req, res) {
//         var reqBody = req.body;
//         var botId = req.params.botId;
//         var eventName = req.params.eventName;

//         serviceHandler(req, res, sdk.runComponentHandler(botId, 'default', eventName, reqBody));
//     });

//     app.get(apiPrefix + '/healtCheck', function (req, res) {
//         res.send('working')
//     })
//     app.get(apiPrefix + '/gethistory', livechat.gethistory);
// }

// module.exports = {
//     load: loadroutes
// };
