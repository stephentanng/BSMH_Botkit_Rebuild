// Download the helper library from https://www.twilio.com/docs/node/install
// Find your Account SID and Auth Token at twilio.com/console
// and set the environment variables. See http://twil.io/secure
const config = require('./config.json');
const accountSid = process.env.TWILIO_ACCOUNT_SID;
const authToken = process.env.TWILIO_AUTH_TOKEN;
const verSid = process.env.TWILIO_VER_SID;
const twilioPhoneNumber = config.IVR.twilioPhoneNumber;
// const client = require('twilio')(accountSid, authToken);

//Send sms with verification OTP to phoneNumber
function sendVerificationToken(phoneNumber) {
    return client.verify.v2.services(verSid)
        .verifications
        .create({ to: phoneNumber, channel: 'sms' })
        .then(verification => {
            return verification
        }).catch(function (err) {
            throw err;
        });
}
//Check verification code for phoneNumber
function checkVerificationToken(phoneNumber, code) {
    return client.verify.v2.services(verSid)
        .verificationChecks
        .create({ to: phoneNumber, code: code })
        .then(verification_check => {
            return verification_check
        }).catch(function (err) {
            throw err;
        });

}
//Send SMS body to phoneNumber
function sendSMS(phoneNumber, body) {
    return client.messages
        .create({ from: twilioPhoneNumber, body: body, to: phoneNumber })
        .then(message => {
            return message;
        }).catch(function (err) {
            throw err;
        });
}

module.exports = {
    send_sms: function (req) {
        phoneNumber = req.body.To;
        body = req.body.twilioMessage;
        return sendSMS(phoneNumber, body).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    },
    send_verification_token: function (req) {
        phoneNumber = req.body.phoneNumber;
        return sendVerificationToken(phoneNumber).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    },
    check_verification_token: function (req) {
        phoneNumber = req.body.phoneNumber;
        code = req.body.verificationCode;
        return checkVerificationToken(phoneNumber, code).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    }
}