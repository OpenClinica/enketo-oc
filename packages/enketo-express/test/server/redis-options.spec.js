const { expect } = require('chai');
const { EventEmitter } = require('events');
const sinon = require('sinon');
const {
    isFedrampEnabled,
    getRedisOptions,
    getFedrampRedisProblems,
    warnIfTlsNotReady,
    TLS_READY_WAIT_MS,
} = require('../../app/lib/redis-options');

const buildConfig = (enabled, mainPassword, cachePassword) => ({
    fedramp: { enabled },
    redis: {
        main: {
            host: 'main.example.com',
            port: '6379',
            password: mainPassword,
        },
        cache: {
            host: 'cache.example.com',
            port: '6380',
            password: cachePassword,
        },
    },
});

describe('Redis options', () => {
    describe('isFedrampEnabled', () => {
        [
            [true, true],
            ['true', true],
            [false, false],
            ['false', false],
            [undefined, false],
            ['True', true],
            [' TRUE ', true],
            [' False ', false],
            // Anything else counts as on, so a typo can't switch protection off
            [null, true],
            ['yes', true],
            ['on', true],
            [1, true],
            ['', true],
        ].forEach(([enabled, expected]) => {
            it(`returns ${expected} when the setting is ${enabled}`, () => {
                expect(isFedrampEnabled(buildConfig(enabled))).to.equal(
                    expected
                );
            });
        });

        it('returns false when there is no FedRAMP setting', () => {
            expect(isFedrampEnabled({ redis: {} })).to.equal(false);
        });
    });

    describe('getRedisOptions', () => {
        const store = { host: 'main.example.com', password: 'secret' };

        it('connects without TLS when FedRAMP is off', () => {
            expect(getRedisOptions(store, false)).to.deep.equal({
                auth_pass: 'secret',
            });
        });

        it('connects over TLS and checks the certificate and host name when FedRAMP is on', () => {
            expect(getRedisOptions(store, true)).to.deep.equal({
                auth_pass: 'secret',
                tls: {
                    servername: 'main.example.com',
                    rejectUnauthorized: true,
                },
            });
        });
    });

    describe('getFedrampRedisProblems', () => {
        it('finds nothing when FedRAMP is off, even without passwords', () => {
            expect(
                getFedrampRedisProblems(buildConfig(false, null, null))
            ).to.deep.equal([]);
        });

        it('finds nothing when FedRAMP is on and both stores have a password', () => {
            expect(
                getFedrampRedisProblems(buildConfig(true, 'one', 'two'))
            ).to.deep.equal([]);
        });

        it('names each store that has no password when FedRAMP is on', () => {
            expect(
                getFedrampRedisProblems(buildConfig(true, null, ''))
            ).to.deep.equal([
                'the Redis main store has no password',
                'the Redis cache store has no password',
            ]);
        });

        it('names only the store that has no password', () => {
            expect(
                getFedrampRedisProblems(buildConfig(true, 'one', null))
            ).to.deep.equal(['the Redis cache store has no password']);
        });

        it('treats a password of only spaces as missing', () => {
            expect(
                getFedrampRedisProblems(buildConfig(true, '   ', 'two'))
            ).to.deep.equal(['the Redis main store has no password']);
        });

        ['yes', 'on', 1, 'tru', '', null].forEach((enabled) => {
            it(`reports an unrecognised setting (${JSON.stringify(
                enabled
            )}) and still checks the passwords`, () => {
                expect(
                    getFedrampRedisProblems(buildConfig(enabled, 'one', null))
                ).to.deep.equal([
                    'fedramp.enabled must be true or false',
                    'the Redis cache store has no password',
                ]);
            });
        });

        [true, 'True', ' false ', undefined].forEach((enabled) => {
            it(`does not report the setting ${JSON.stringify(
                enabled
            )} as unrecognised`, () => {
                expect(
                    getFedrampRedisProblems(buildConfig(enabled, 'one', 'two'))
                ).to.deep.equal([]);
            });
        });
    });

    describe('warnIfTlsNotReady', () => {
        let clock;
        let consoleError;

        beforeEach(() => {
            clock = sinon.useFakeTimers();
            consoleError = sinon.stub(console, 'error');
        });

        afterEach(() => {
            clock.restore();
            consoleError.restore();
        });

        it('logs an error naming the store when Redis is not ready in time', () => {
            warnIfTlsNotReady(new EventEmitter(), 'main');
            clock.tick(TLS_READY_WAIT_MS);

            expect(consoleError.calledOnce).to.equal(true);
            expect(consoleError.firstCall.args[0]).to.contain(
                'the Redis main store has not completed a TLS connection'
            );
        });

        it('logs nothing when Redis becomes ready in time', () => {
            const client = new EventEmitter();
            warnIfTlsNotReady(client, 'cache');
            client.emit('ready');
            clock.tick(TLS_READY_WAIT_MS * 2);

            expect(consoleError.called).to.equal(false);
        });
    });
});
