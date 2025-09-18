
/**
 * @module Key base Autherization Middleware
 */
var _ = require("lodash");
var jwt = require("jwt-simple");
var config = require('../../../../config');
var apiPrefix = config.app.apiPrefix;
var credentials = config.credentials;
var botIdregex = /(?<botId>st-[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-5[0-9a-fA-F]{3}-[89abAB][0-9a-fA-F]{3}-[0-9a-fA-F]{12})/;

function APIKeyMiddleware() {
	// Checking the api key with config
    function isValidAPI(header, url) {
    if (apiPrefix && apiPrefix.length > 0){
        if (url.startsWith(apiPrefix)) {
        url = url.slice(apiPrefix.length);
        if (url.startsWith('/')) {
        url = url.slice(1); // remove leading slash
    }
    }
    }

    const match = url.match(botIdregex);
    const botId = match?.groups?.botId;

    if (!botId || !credentials[botId]) {
        console.warn("❌ botId not found or invalid in URL:", url);
        return false;
    }

    const cred = credentials[botId];

    // Deprecated API key method
    if (_.has(header, 'apikey')) {
        if (header.apikey === cred.apikey)
            return true;
    }

    // JWT-based authentication
    if (_.has(header, 'token')) {
        try {
            const decoded = jwt.decode(header.token, cred.apikey);
            //console.log("✅ Decoded JWT appId:", decoded.appId);
            return decoded.appId === cred.appId;
        } catch (e) {
            console.info("❌ Invalid JWT token:", e.message);
            return false;
        }
    }

    return false;
}
    return function(req, res, next) {
		if(isValidAPI(req.headers, req.url)){
			return next();
        }
        var error = {
            msg: "Invalid apikey",
            code: 4002
        };
        var errors = [error];
        var resp = {};
        resp.errors = errors;
        res.status(401);
        res.setHeader('response-error-description', JSON.stringify(resp));
        return res.json(resp);
    };
}

module.exports = APIKeyMiddleware;
