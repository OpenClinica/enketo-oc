const request = require('supertest');
const http = require('http');
const nock = require('nock');
const { expect } = require('chai');
const sinon = require('sinon');
const communicator = require('../../app/lib/communicator');
const mediaLib = require('../../app/lib/media');
const config = require('../../app/models/config-model').server;
const app = require('../../config/express');

const testHTMLBody = 'im in.';
const portHTML = 1234;
const testHTMLURL = `http://localhost:${portHTML}/`;
const testHTMLMetaURL = `http://0.0.0.0:${portHTML}/`;
const testHTMLValidHTTPSURL =
    'https://www.w3.org/People/mimasa/test/imgformat/img/w3c_home_2.jpg';

describe('Media controller', () => {
    const enketoId = 'surveyA';
    const hostURLs = [testHTMLURL, testHTMLMetaURL, testHTMLValidHTTPSURL];

    /** @type {sinon.SinonSandbox} */
    let sandbox;

    /** @type {sinon.SinonFakeTimers} */
    let timers;

    /** @type {string} */
    let requestURL;

    /** @type {string} */
    let requestMetaURL;

    /** @type {string} */
    let requestValidHTTPSURL;

    /** @type {string[]} */
    let mediaURLs;

    /** @type {http.Server} */
    let server;

    beforeEach(async () => {
        sandbox = sinon.createSandbox();
        timers = sinon.useFakeTimers({
            toFake: ['setTimeout'],
        });

        sandbox.stub(mediaLib, 'getHostURLOptions').callsFake((req) => ({
            basePath: app.get('base path'),
            deviceId: 'fake',
            requestPath: req.url,
        }));

        const manifest = [
            {
                filename: 'request.html',
                downloadUrl: testHTMLURL,
            },
            {
                filename: 'meta.html',
                downloadUrl: testHTMLMetaURL,
            },
            {
                filename: 'https.jpg',
                downloadUrl: testHTMLValidHTTPSURL,
            },
        ];

        sandbox.stub(communicator, 'getManifest').resolves({ manifest });

        const mediaMap = await mediaLib.getMediaMap(
            enketoId,
            manifest,
            mediaLib.getHostURLOptions({
                url: `${app.get('base path')}transform/xform/${enketoId}`,
                headers: {},
            })
        );

        requestURL = mediaMap['request.html'];
        requestMetaURL = mediaMap['meta.html'];
        requestValidHTTPSURL = mediaMap['https.jpg'];

        mediaURLs = [requestURL, requestMetaURL, requestValidHTTPSURL];

        const { origin, pathname } = new URL(testHTMLValidHTTPSURL);

        nock(origin)
            .get(pathname)
            .reply(200, { hostURL: testHTMLValidHTTPSURL });

        server = http.createServer((req, res) => {
            res.writeHead(200, { 'Content-Type': 'text/plain' });
            res.end(testHTMLBody);
        });

        await new Promise((resolve, reject) => {
            server.on('error', reject);
            server.listen(portHTML, () => {
                server.removeListener('error', reject);
                resolve();
            });
        });
    });

    afterEach(async () => {
        timers.runAll();
        timers.restore();

        let caught;

        try {
            await new Promise((resolve, reject) => {
                if (server == null) {
                    reject();
                }

                server.close((error) => {
                    if (error != null) {
                        reject(error);
                    } else {
                        resolve();
                    }
                });
            });
        } catch (error) {
            caught = error;
        }

        nock.cleanAll();
        sandbox.restore();

        if (caught != null) {
            throw caught;
        }
    });

    it('requests the URL in a cached media map', async () => {
        for await (const [index, mediaURL] of mediaURLs.entries()) {
            const hostURL = hostURLs[index];
            const { origin, pathname } = new URL(hostURL);

            nock(origin).get(pathname).reply(200, { hostURL });

            await request(app).get(mediaURL).expect(200, { hostURL });
        }
    });
});

describe('Media controller: protected preview media (OC-30019)', () => {
    const host = 'https://build.example.com';
    const mediaPath =
        '/form-service/api/auth/encrypted-versions/1/artifacts/a%20b&c.png';

    /** @type {sinon.SinonSandbox} */
    let sandbox;

    const getMedia = (url, authorization = 'Bearer abc') => {
        const req = request(app)
            .get(`${app.get('base path')}/media/preview`)
            .query({ url });

        return authorization ? req.set('Authorization', authorization) : req;
    };

    beforeEach(() => {
        sandbox = sinon.createSandbox();
        sandbox
            .stub(config, 'preview form hosts')
            .get(() => ['build.example.com']);
    });

    afterEach(() => {
        sandbox.restore();
        nock.cleanAll();
    });

    it('returns the file, fetched with the token', async () => {
        nock(host, { reqheaders: { authorization: 'Bearer abc' } })
            .get(mediaPath)
            .reply(200, 'image', { 'Content-Type': 'image/png' });

        const res = await getMedia(host + mediaPath).expect(200);

        expect(res.headers['content-type']).to.equal('image/png');
        expect(res.body.toString()).to.equal('image');
    });

    it('encodes file names with non-ASCII characters', async () => {
        nock(host)
            .get(mediaPath.replace('a%20b&c', '%E6%97%A5%C3%A9'))
            .reply(200, 'image', { 'Content-Type': 'image/png' });

        await getMedia(host + mediaPath.replace('a%20b&c', '日é')).expect(200);
    });

    it('requires a token', async () => {
        const scope = nock(host).get(mediaPath).reply(200, 'image');

        await getMedia(host + mediaPath, null).expect(401);

        expect(scope.isDone()).to.equal(false);
    });

    it('passes on the upstream status', async () => {
        nock(host).get(mediaPath).reply(401);

        await getMedia(host + mediaPath).expect(401);
    });

    it('does not follow redirects', async () => {
        nock(host)
            .get(mediaPath)
            .reply(302, '', { Location: 'http://169.254.169.254/latest' });
        const metadata = nock('http://169.254.169.254')
            .get('/latest')
            .reply(200, 'secret');

        await getMedia(host + mediaPath).expect(302);

        expect(metadata.isDone()).to.equal(false);
    });

    [
        `https://evil.example.com${mediaPath}`,
        `${host}/form-service/api/encrypted-versions/1/artifacts/a.png`,
        `${host}/a.png?x=/api/auth/encrypted-versions/`,
        `${host}/form-service/api/auth/encrypted-versions/../../forms`,
        `http://build.example.com${mediaPath}`,
        `${host}/other${mediaPath}`,
        `${host}${mediaPath.replace('/form-service/', '/other/')}`,
        'file:///etc/passwd',
        undefined,
    ].forEach((url) => {
        it(`rejects ${url}`, async () => {
            await getMedia(url).expect(403);
        });
    });
});
