import {
    isAuthPreviewUrl,
    loadAuthMedia,
    requestPreviewToken,
} from '../../public/js/src/module/preview-auth';
import settings from '../../public/js/src/module/settings';

const HOST = 'https://b.test';
const BASE = `${HOST}/form-service/api/auth/encrypted-versions/1/artifacts/`;
const FORM_URL = `${BASE}b.test:form-preview.xml`;

describe('Protected previews (OC-30019)', () => {
    /** @type {import('sinon').SinonSandbox} */
    let sandbox;

    beforeEach(() => {
        sandbox = sinon.createSandbox();
    });

    afterEach(() => {
        sandbox.restore();
    });

    describe('isAuthPreviewUrl', () => {
        [
            [FORM_URL, true],
            [FORM_URL.replace('/auth/', '/'), false],
            ['https://kpi.test/api/v2/asset_snapshots/a.xml', false],
            [`${HOST}/a.xml?x=/api/auth/encrypted-versions/`, false],
            [FORM_URL.replace('https:', 'http:'), false],
            [FORM_URL.replace('/form-service/', '/other/form-service/'), false],
            [FORM_URL.replace('/form-service/', '/other/'), false],
            ['not a url', false],
        ].forEach(([url, expected]) => {
            it(`returns ${expected} for ${url}`, () => {
                expect(isAuthPreviewUrl(url)).to.equal(expected);
            });
        });
    });

    describe('requestPreviewToken', () => {
        /** @type {HTMLIFrameElement} */
        let iframe;
        let parentWindow;
        let postMessage;

        const reply = (source, data) =>
            window.dispatchEvent(new MessageEvent('message', { source, data }));

        const catchError = (promise) =>
            promise.then(
                () => null,
                (error) => error
            );

        beforeEach(() => {
            iframe = document.createElement('iframe');
            document.body.append(iframe);
            parentWindow = iframe.contentWindow;
            postMessage = sandbox.stub(parentWindow, 'postMessage');
        });

        afterEach(() => {
            iframe.remove();
        });

        it('asks the parent and resolves with its token', async () => {
            const promise = requestPreviewToken(parentWindow);

            reply(parentWindow, 'some other message');
            reply(parentWindow, { type: 'oc-preview-token', token: 'abc' });

            expect(await promise).to.equal('abc');
            expect(postMessage.args).to.deep.equal([
                [{ type: 'oc-preview-token-request' }, '*'],
            ]);
        });

        it('ignores a reply from another window', async () => {
            const promise = requestPreviewToken(parentWindow, 20);

            reply(window, { type: 'oc-preview-token', token: 'abc' });

            expect(await catchError(promise)).to.be.an('error');
        });

        it('rejects when the parent has no token', async () => {
            const promise = requestPreviewToken(parentWindow);

            reply(parentWindow, { type: 'oc-preview-token', token: null });

            expect(await catchError(promise)).to.be.an('error');
        });

        it('rejects at once when there is no parent', async () => {
            const start = Date.now();

            expect(await catchError(requestPreviewToken(window))).to.be.an(
                'error'
            );
            expect(Date.now() - start).to.be.below(1000);
        });
    });

    describe('loadAuthMedia', () => {
        /** @type {string[]} */
        let missing;
        let fetchStub;

        const proxied = (url) =>
            `/base-path/media/preview?url=${encodeURIComponent(url)}`;

        beforeEach(() => {
            missing = [];
            sandbox.stub(settings, 'basePath').get(() => '/base-path');
            fetchStub = sandbox
                .stub(window, 'fetch')
                .callsFake(async (url) => ({
                    ok: !missing.some((item) => url === proxied(item)),
                    status: 200,
                    blob: async () => new Blob([url], { type: 'text/plain' }),
                }));
        });

        it('loads protected media with the token', async () => {
            const { form, model, languageMap } = await loadAuthMedia(
                {
                    form: `<form><img src="${BASE}a.png"/><img src="${BASE}a.png"/><a href="${BASE}b.png">b</a></form>`,
                    model: `<model><instance id="c" src="${BASE}c.csv"/></model>`,
                    languageMap: { en: 'en' },
                },
                FORM_URL,
                'abc'
            );
            const options = { headers: { Authorization: 'Bearer abc' } };

            expect(fetchStub.args).to.have.deep.members([
                [proxied(`${BASE}a.png`), options],
                [proxied(`${BASE}b.png`), options],
                [proxied(`${BASE}c.csv`), options],
            ]);
            expect(form).to.match(
                /^<form><img src="(blob:[^"]+)"\/><img src="\1"\/><a href="blob:[^"]+">b<\/a><\/form>$/
            );
            expect(model).to.match(
                /^<model><instance id="c" src="blob:[^"]+"\/><\/model>$/
            );
            expect(languageMap).to.deep.equal({ en: 'en' });
        });

        it('never sends the token elsewhere', async () => {
            const transformed = {
                form: `<form><img src="${BASE.replace(
                    HOST,
                    'https://evil.test'
                )}a.png"/><img src="data:,"/></form>`,
                model: `<model><instance id="u" src="${HOST}/form-service/api/storage/artifacts/users.xml"/></model>`,
            };

            expect(
                await loadAuthMedia(transformed, FORM_URL, 'abc')
            ).to.deep.equal(transformed);
            expect(fetchStub.called).to.equal(false);
        });

        it('keeps the form when a file is missing', async () => {
            missing = [`${BASE}a.png`];

            const { form } = await loadAuthMedia(
                {
                    form: `<form><img src="${BASE}a.png"/><img src="${BASE}b.png"/></form>`,
                    model: '<model/>',
                },
                FORM_URL,
                'abc'
            );

            expect(form).to.contain(`<img src="${BASE}a.png"/>`);
            expect(form).to.match(/<img src="blob:[^"]+"\/><\/form>$/);
        });

        it('handles names with spaces and ampersands', async () => {
            const { form } = await loadAuthMedia(
                {
                    form: `<form><img src="${BASE}a%20b&amp;c.png"/></form>`,
                    model: '<model/>',
                },
                FORM_URL,
                'abc'
            );

            expect(fetchStub.firstCall.args[0]).to.equal(
                proxied(`${BASE}a%20b&c.png`)
            );
            expect(form).to.match(/^<form><img src="blob:[^"]+"\/><\/form>$/);
        });

        it('does not mix up similar names', async () => {
            const { form } = await loadAuthMedia(
                {
                    form: `<form><img src="${BASE}a.png"/><img src="${BASE}a.png.jpg"/></form>`,
                    model: '<model/>',
                },
                FORM_URL,
                'abc'
            );
            const sources = [...form.matchAll(/src="(blob:[^"]+)"/g)].map(
                (match) => match[1]
            );

            expect(new Set(sources).size).to.equal(2);
            expect(sources[1]).not.to.contain('.jpg');
        });
    });
});
