# BSMH Note

To test locally, need to have ngrok, redis, and then the botkit running:  
ngrok: *npx ngrok http 8003*
redis: *sudo service redis-server start* (this must be run in wsl, see below)
botkit: *node app.js*

Redis command must be run in wsl: (command is just 'wsl') Windows Subystem for Linux.

then in the botbuilder replace the Universal Bot botkit callback url with your ngrok link + '/botkit' in integrations -> botkit (ex. https://0089-65-31-33-182.ngrok.io/botkit) This is published under API extensions -> BotKit.

You also need to replace the environment variable BOTKIT_ENDPOINT in ITAssist if you are running agent transfer, or file upload to a ticket (change it to the same endpoint as the UB) This is published under settings -> bot variables.

Or environment variable BOTKIT_API in PwdReset if testing the password reset bot. (same endpoint as mentioned above)


# Troubleshooting
If botkit gives a response but the bot itself isn't responding, try in your wsl console: 
  
  redis-cli
  
  FLUSHALL

If you aren't recieving an agent response, check if ngrok is recieving any requests to /botkit/sendToBotUser . If it isn't, and you are sure agent transfer is triggering on the Kore side, the endpoint in ServiceNow may be wrong

# Additional Agent Transfer Instructions for Virtual Agent
If you want to recieve Virtual Agent messages back to a local botkit, you will need to ask the on-call ServiceNow dev to update the 'VA Bot to Bot' REST message record to your ngrok link + /botkit/sendToBotUser (ex. https://0089-65-31-33-182.ngrok.io/botkit/sendToBotUser) They have to update both of the fields inside this record.

Steps 8 & 9 in the following KB have post-clone instructions for the ServiceNow devs to update this to the permanent endpoints.
https://bsmhealth.service-now.com/nav_to.do?uri=%2Fkb_view.do%3Fsys_kb_id%3Dd6e48f2887f1a1d464c776e5cebb3525

# BotKit

Kore Bot Server SDK is set of libraries which gives you more control over the bots you build on Kore Bots platform. Once you build the Dialog task using Dialog Editor, you can subscribe to all the message and webhook events. You can easily add event handlers in the SDK and get the handle over the messages and webhook events

Visit https://developer.kore.ai/docs/bots/sdks/using-the-botkit-sdk/  for configuration instructions and API documentation.
