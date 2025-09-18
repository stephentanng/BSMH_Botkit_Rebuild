//const { default: test } = require('node:test');
const SnowChatNew = require('../SnowChatNew');
const fs = require('fs');

const articles = JSON.parse(fs.readFileSync("test/articles_pto.json", 'utf8'));

test('get pto article', () => {
    expect(SnowChatNew.checkArticles("58967fa387d0099098200d0d0ebb3579", articles)).toBe(articles[0]);
});

test('get pto article by name', () => {
    expect(SnowChatNew.checkArticles("PTO Cash-Out and Carryover - Resource for Associate Services", articles)).toBe(articles[1]);
});

test('get dummy article - show more articles', () => {
    article = {
        'id': "Show More Articles"
    };
    expect(SnowChatNew.checkArticles("Show More Articles", articles)).toStrictEqual(article);
});

test('get dummy article - Need Additional Assistance Finding Something?', () => {
    article = {
        'id': "Need Additional Assistance Finding Something?"
    };
    expect(SnowChatNew.checkArticles("Need Additional Assistance Finding Something?", articles)).toStrictEqual(article);
});

test('get null article', () => {
    expect(SnowChatNew.checkArticles("Show More", articles)).toBe(null);
});