const request = require('request-promise');
const config = require('./config.json');
const username = config.IVR.IAM_username;
const password = config.IVR.IAM_password;
const IAM_PATH = config.IVR.IAM_path;
//Info for the routes used at https://iam.health-partners.org/iamapi_dev/index.html

//Returns a JWT authorization token for use with the other IAM routes, used as the 'auth' parameter.
//Username and password are specified in the body rather than an auth header.
//Username and password will be changed when we're ready to go to prod.
function getToken(){
    var options = {
        method: 'POST',
        uri: IAM_PATH + '/Token/GetToken',
        json: true,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Accept': 'application/json'
        }
    };
    options.body = {
        "username": username,
        "password": password
    }
    return request(options).then(function (res) {
        return Promise.resolve(res);
    }).catch(function (err) {
        return Promise.reject(err);
    });
}

//Get AD user information given a user ID and the last 4 digits of their SSN.
function validateUser(auth, accountName, SSN){
    var options = {
        method: 'POST',
        uri: IAM_PATH + '/Faith/ValidateUser',
        json: true,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Accept': 'application/json',
            'Authorization': auth
        },
        body: {
            'accountName': accountName,
            'uniqueId': SSN
        },
    };
    return request(options).then(function (res) {
        return Promise.resolve(res);
    }).catch(function (err) {
        return Promise.reject(err);
    });
}

//Unlock user account. Should only be called after verifying last 4 of SSN with validateUser.
function unlockAccount(auth, accountName, SSN){
    var options = {
        method: 'POST',
        uri: IAM_PATH + '/Faith/UnlockAccount',
        json: true,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Accept': 'application/json',
            'Authorization': auth
        },
        body: {
            'accountName': accountName,
            'uniqueId': SSN
        },
    };
    return request(options).then(function (res) {
        return Promise.resolve(res);
    }).catch(function (err) {
        return Promise.reject(err);
    });
}

//Reset user password to a random password in whatever format the AD team uses.
//Should only be called after verifying last 4 of SSN with validateUser.
function resetPassword(auth, accountName, SSN){
    var options = {
        method: 'POST',
        uri: IAM_PATH + '/Faith/ResetPassword',
        json: true,
        headers: {
            'Content-Type': 'application/json',  // Set automatically
            'Accept': 'application/json',
            'Authorization': auth
        },
        body: {
            'accountName': accountName,
            'uniqueId': SSN
        },
    };
    return request(options).then(function (res) {
        return Promise.resolve(res);
    }).catch(function (err) {
        return Promise.reject(err);
    });
}

module.exports = {
    get_token: getToken,
    validate_user: function (req) {
        let auth = req.body.auth;
        let accountName = req.body.accountName;
        let SSN = req.body.SSN;
        return validateUser(auth, accountName, SSN).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    },
    unlock_account: function (req) {
        let auth = req.body.auth;
        let accountName = req.body.accountName;
        let SSN = req.body.SSN;
        return unlockAccount(auth, accountName, SSN).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    },
    reset_password: function (req) {
        let auth = req.body.auth;
        let accountName = req.body.accountName;
        let SSN = req.body.SSN;
        return resetPassword(auth, accountName, SSN).then(res => {
            return res;
        }).catch(function (err) {
            throw err;
        });
    }
}