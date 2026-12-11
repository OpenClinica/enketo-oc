/**
 * @module redis-options
 */

const STORES = ['main', 'cache'];
const TLS_READY_WAIT_MS = 10000;

const FEDRAMP_VALUES = [true, false, 'true', 'false'];

/**
 * Reads the FedRAMP setting, ignoring case and surrounding spaces in text values.
 *
 * @param {object} config - server configuration
 * @return {*} the setting value
 */
const getFedrampSetting = (config) => {
    const value = config.fedramp ? config.fedramp.enabled : undefined;

    return typeof value === 'string' ? value.trim().toLowerCase() : value;
};

/**
 * Tells whether FedRAMP mode is on. Any value other than an unset or false one
 * counts as on, so a mistyped value (or null) can't switch the protection off.
 *
 * @param {object} config - server configuration
 * @return {boolean} whether FedRAMP mode is on
 */
const isFedrampEnabled = (config) => {
    const value = getFedrampSetting(config);

    return !(value === undefined || value === false || value === 'false');
};

/**
 * Builds the connection options for one Redis store.
 *
 * @param {{host: string, password: string|null}} store - Redis store settings
 * @param {boolean} fedrampEnabled - whether FedRAMP mode is on
 * @return {object} options for redis.createClient
 */
const getRedisOptions = (store, fedrampEnabled) => {
    const options = { auth_pass: store.password };

    if (fedrampEnabled) {
        // Encrypt the connection and check the server certificate matches the host.
        // The check is set explicitly so NODE_TLS_REJECT_UNAUTHORIZED can't switch it off.
        options.tls = { servername: store.host, rejectUnauthorized: true };
    }

    return options;
};

/**
 * Lists why FedRAMP mode can't be used with the current settings.
 *
 * @param {object} config - server configuration
 * @return {Array<string>} problems found, empty when there are none
 */
const getFedrampRedisProblems = (config) => {
    const problems = [];
    const value = getFedrampSetting(config);

    if (value !== undefined && !FEDRAMP_VALUES.includes(value)) {
        problems.push('fedramp.enabled must be true or false');
    }

    if (isFedrampEnabled(config)) {
        STORES.forEach((name) => {
            const { password } = config.redis[name];

            if (typeof password !== 'string' || !password.trim()) {
                problems.push(`the Redis ${name} store has no password`);
            }
        });
    }

    return problems;
};

/**
 * Logs an error if a Redis store doesn't finish its TLS connection in time.
 *
 * @param {import('events').EventEmitter} client - Redis client
 * @param {string} name - Redis store name
 */
const warnIfTlsNotReady = (client, name) => {
    const timer = setTimeout(() => {
        console.error(
            `FedRAMP mode is on, but the Redis ${name} store has not completed a TLS connection after ${
                TLS_READY_WAIT_MS / 1000
            } seconds. Check that Redis is configured for TLS.`
        );
    }, TLS_READY_WAIT_MS);

    // Don't keep the process alive just for this check
    timer.unref();
    client.once('ready', () => clearTimeout(timer));
};

module.exports = {
    isFedrampEnabled,
    getRedisOptions,
    getFedrampRedisProblems,
    warnIfTlsNotReady,
    TLS_READY_WAIT_MS,
};
