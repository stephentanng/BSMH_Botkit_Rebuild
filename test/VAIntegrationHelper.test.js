const VA = require('../VAIntegrationHelper');
const config = require('./test_config.json');
const YOUR_EMAIL = config.your_email;
const SNOW_AUTH = config.snow_auth_token;

//Begin Agent Availability Tests
test('check IT expect available agents', () => {
    let req = {
        "headers": {"auth": SNOW_AUTH},
        "body": {
            "requestId": "12345",
            "clientSessionId": "12345",
            "userId": "test-1",
            "emailId": YOUR_EMAIL,
            "silentMessage": false,
            "botToBot": true,
            "queue": ""
        }
    };
    req.body.queue = 'IT';
    return VA.checkAgentAvailability(req).then(res => {
        expect(res.body.agentsAvailable).toBe("yes");
    });
});

test('check HR expect no available agents', () => {
    let req = {
        "headers": {"auth": SNOW_AUTH},
        "body": {
            "requestId": "12345",
            "clientSessionId": "12345",
            "userId": "test-2",
            "emailId": YOUR_EMAIL,
            "silentMessage": false,
            "botToBot": true,
            "queue": ""
        }
    };
    req.body.queue = 'HR';
    return VA.checkAgentAvailability(req).then(res => {
        expect(res.body.agentsAvailable).toBe("no");
    });
});

test('check bad queue expect 400', () => {
    let req = {
        "headers": {"auth": SNOW_AUTH},
        "body": {
            "requestId": "12345",
            "clientSessionId": "12345",
            "userId": "test-3",
            "emailId": YOUR_EMAIL,
            "silentMessage": false,
            "botToBot": true,
            "queue": ""
        }
    };
    req.body.queue = 'ABC';
    return VA.checkAgentAvailability(req).then(res => {
        fail('should throw 400');
    }).catch(function (err) {
        expect(err.statusCode).toBe(400);
    });
});

test('check bad auth expect 401', () => {
    let req = {
        "headers": {"auth": SNOW_AUTH},
        "body": {
            "requestId": "12345",
            "clientSessionId": "12345",
            "userId": "test-4",
            "emailId": YOUR_EMAIL,
            "silentMessage": false,
            "botToBot": true,
            "queue": ""
        }
    };
    req.body.queue = 'IT';
    req.headers.auth = 'ABC';
    return VA.checkAgentAvailability(req).then(res => {
        fail('should throw 401');
    }).catch(function (err) {
        expect(err.statusCode).toBe(401);
    });
});

//Begin storeToken tests
test('store and get token success', () => {
    let req = {
        "headers": {"authorization": SNOW_AUTH},
        "body": {
            "visitorId": "12345"
        }
    };
    return VA.storeToken(req).then(res => {
        return VA.getToken(req.body.visitorId).then(res => {
            expect(res).toBe(SNOW_AUTH);
        });
    });
});

test('store token no auth expect 401', () => {
    let req = {
        "headers": {},
        "body": {
            "visitorId": "12345"
        }
    };
    return VA.storeToken(req).then(res => {
        fail('should throw 401');
    }).catch(function (err) {
        expect(err.status).toBe(401);
    });
});

test('store token no visitorId expect 400', () => {
    let req = {
        "headers": {"authorization": SNOW_AUTH},
        "body": {
        }
    };
    return VA.storeToken(req).then(res => {
        fail('should throw 400');
    }).catch(function (err) {
        expect(err.status).toBe(400);
    });
});