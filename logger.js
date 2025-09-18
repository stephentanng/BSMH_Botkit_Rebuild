const config = require("./config");
const log4js = require('log4js');
var fileName = config.logger.path;
var errorLogsfileName = config.logger.pathforErrorLogs;
var level = "all";
if (config.environment == "prod") {
    level = 'info'
}
log4js.configure({
    appenders: {
        BSMH_Botkit: 
        {
            type: 'file',
            filename: fileName, 
            pattern: "yyyy-MM-dd.log",
            alwaysIncludePattern: true
        },
        errorLog:{
            type: 'file',
            filename: errorLogsfileName, 
            pattern: 'yyyy-MM-dd.log',
            alwaysIncludePattern: true
        },
        logLevelFilter: {  type:'logLevelFilter',level: 'error', appender: 'errorLog' }       
    },
    categories: {
        default: {
            appenders: ['BSMH_Botkit','logLevelFilter'],
            level: level
        }
    }
});
var logger = log4js.getLogger('BSMH_Botkit');
Object.defineProperty(exports, "LOG", {
    value: logger,
});
