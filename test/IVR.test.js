const IAM = require('../IAMIntegration');
const twilio = require('../twilioIntegration');
const config = require('./test_config.json');
const readline = require('readline');

//See https://www.technicalfeeder.com/2022/03/how-to-write-unit-tests-for-a-user-input-value/ for below
function promptUserInput(question = "") {
    return new Promise((resolve) => {
        const rl = readline.createInterface({
            input: process.stdin,
            output: process.stdout
        });

        rl.question(question, (userInput) => {
            rl.close();
            resolve(userInput);
        });
    });
}
//Belows cleaning of the phone number for Twilio is done in the botbuilder, currently.
const phone_number_for_twilio = '+' + config.your_phone_number.replace(/\D/g,'');
const landline_for_twilio = '+' + config.landline_number.replace(/\D/g,'');

let IAM_token; //Get in the first test

//Begin IAM Tests =============================================================================
test('get token', () => {
    return IAM.get_token().then(res => {
        expect(res.displayName).toBe("Faith Bot");
        expect(res.token);
        expect(res.tokenExpires);
        expect(res.userId).toBe("faith");
        IAM_token = res.token;
    });
});

test('validate user working normal', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": config.AD_user_ID,
        "SSN": config.AD_SSN
    }};
    return IAM.validate_user(req).then(res => {
        expect(res.doesUserExist).toBe(true);
        expect(res.isUserEnabled).toBe(true);
        expect(res.isAccountLocked).toBe(false);
        expect(res.isLast4Valid).toBe(true);
        expect(res.telephoneNumber).toBe(config.your_phone_number);
        expect(res.userDomain);
        expect(res.resultMessage).toBe('Success');
    });
});

test('validate user incorrect SSN', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": config.AD_user_ID,
        "SSN": "1234"
    }};
    return IAM.validate_user(req).then(res => {
        expect(res.doesUserExist).toBe(true);
        expect(res.isUserEnabled).toBe(true);
        expect(res.isAccountLocked).toBe(false);
        expect(res.isLast4Valid).toBe(false);
        expect(res.telephoneNumber).toBe(config.your_phone_number);
        expect(res.userDomain);
        expect(res.resultMessage).toBe('Success');
    });
});

test('validate user nonexistent userID', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": "abcdefghijklmopq123456",
        "SSN": "1234"
    }};
    return IAM.validate_user(req).then(res => {
        fail('should throw 404');
    }).catch(function (err) {
        expect(err.statusCode).toBe(404);
    });
});

test('validate user bad auth', () => {
    let req = { "body": {
        "auth": 'Bearer ' + '1',
        "accountName": "abcdefghijklmopq123456",
        "SSN": "1234"
    }};
    return IAM.validate_user(req).then(res => {
        fail('should throw 401');
    }).catch(function (err) {
        expect(err.statusCode).toBe(401);
    });
});

test('reset password working normal', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": config.AD_user_ID,
        "SSN": config.AD_SSN
    }};
    return IAM.reset_password(req).then(res => {
        expect(res.password);
        expect(res.resultMessage).toBe('Success');
    });
});

test('reset password incorrect SSN', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": config.AD_user_ID,
        "SSN": "1234"
    }};
    return IAM.reset_password(req).then(res => {
        fail('should throw 400');
    }).catch(function (err) {
        expect(err.statusCode).toBe(400);
    });
});

test('reset password nonexistent userID', () => {
    let req = { "body": {
        "auth": 'Bearer ' + IAM_token,
        "accountName": "abcdefghijklmopq123456",
        "SSN": "1234"
    }};
    return IAM.reset_password(req).then(res => {
        fail('should throw 400');
    }).catch(function (err) {
        expect(err.statusCode).toBe(400);
    });
});

test('reset password bad auth', () => {
    let req = { "body": {
        "auth": 'Bearer ' + '1',
        "accountName": "abcdefghijklmopq123456",
        "SSN": "1234"
    }};
    return IAM.reset_password(req).then(res => {
        fail('should throw 401');
    }).catch(function (err) {
        expect(err.statusCode).toBe(401);
    });
});

//Begin Twilio tests ==========================================================================
//Timeout increased to get user input from console (which is done as a promise). Twilio shouldn't take long.
jest.setTimeout(25000);
//=============================================================================================
test('send sms works', () => {
    let req = { "body": {
        "To": phone_number_for_twilio,
        "twilioMessage": "Answer y in console"
    }};
    return twilio.send_sms(req).then(res => {
        return promptUserInput("Did you recieve a text?\n").then(answer => {
            expect(answer.substring(0,1)).toBe('y');
        })
    });
});

test('verify correct code', () => {
    let req = { "body": {
        "phoneNumber": phone_number_for_twilio
    }};
    return twilio.send_verification_token(req).then(res => {
        expect(res.status).toBe('pending');
        return promptUserInput("Input the verification code.\n").then(answer => {
            req.body.verificationCode = answer;
            return twilio.check_verification_token(req).then(res => {
                expect(res.status).toBe('approved');
            });
        });
    });
});

test('verify wrong code', () => {
    let req = { "body": {
        "phoneNumber": phone_number_for_twilio
    }};
    return twilio.send_verification_token(req).then(res => {
        expect(res.status).toBe('pending');
        req.body.verificationCode = '12345';
        return twilio.check_verification_token(req).then(res => {
            expect(res.status).toBe('pending');
        });
    });
});

test("verify landline won't send", () => {
    let req = { "body": {
        "phoneNumber": landline_for_twilio
    }};
    return twilio.send_verification_token(req).then(res => {
        fail('should throw 403 with code 60205');
    }).catch(function (err) {
        expect(err.status).toBe(403);
        expect(err.code).toBe(60205);
    });
});