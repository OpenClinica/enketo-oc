const redis = require('redis');
const config = require('../models/config-model').server;
const {
    isFedrampEnabled,
    getRedisOptions,
    warnIfTlsNotReady,
} = require('./redis-options');

const fedrampEnabled = isFedrampEnabled(config);

const mainClient = redis.createClient(
    config.redis.main.port,
    config.redis.main.host,
    getRedisOptions(config.redis.main, fedrampEnabled)
);

const cacheClient = redis.createClient(
    config.redis.cache.port,
    config.redis.cache.host,
    getRedisOptions(config.redis.cache, fedrampEnabled)
);

if (fedrampEnabled) {
    warnIfTlsNotReady(mainClient, 'main');
    warnIfTlsNotReady(cacheClient, 'cache');
}

module.exports = {
    mainClient,
    cacheClient,
};
