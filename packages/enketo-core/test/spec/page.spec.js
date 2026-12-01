import loadForm from '../helpers/load-form';
import reasons from '../../src/js/reasons';

describe('Pages mode', () => {
    // Adding a repeat page calls reasons.validate(), which inserts its section before .form-footer.
    let formFooter;

    before(() => {
        formFooter = document.createElement('section');
        formFooter.className = 'form-footer';
        document.body.append(formFooter);
    });

    after(() => {
        formFooter.remove();
    });

    describe('Initial loading if form includes repeats-as-page', () => {
        /** @type {import('sinon').SinonSandbox} */
        let sandbox;

        /** @type {SinonFakeTimers} */
        let timers;

        beforeEach(() => {
            sandbox = sinon.createSandbox();
            timers = sandbox.useFakeTimers();
        });

        afterEach(() => {
            timers.runAll();

            timers.clearTimeout();
            timers.clearInterval();
            timers.restore();
            sandbox.restore();
        });

        it('loads to the proper first page', () => {
            const form = loadForm('pages.xml');
            form.init();

            // something asynchronous happening, validation probably
            const firstQuestion = form.view.html.querySelector('.question');
            const currentInModule = form.pages.current;
            const currentInView = form.view.html.querySelector('.current');

            timers.runAll();

            expect(currentInModule).to.equal(firstQuestion);
            expect(currentInView).to.equal(firstQuestion);
        });

        it('loads to the proper first page if the form contains only a repeat and nothing outside it', () => {
            const form = loadForm('repeat-only-pages.xml');
            form.init();

            expect(form.pages.current).not.to.equal(null);
            expect(form.pages.current.classList.contains('current')).to.equal(
                true
            );
            expect(form.pages.current).to.equal(
                form.view.html.querySelector('.or-repeat')
            );
        });
    });

    describe('OC-29480: data-page replaces the invalid role="page"', () => {
        it('marks every page with data-page and none with role="page"', () => {
            const form = loadForm('pages.xml');
            form.init();

            expect(form.pages.activePages.length).to.be.above(0);
            form.pages.activePages.forEach((page) => {
                expect(page.hasAttribute('data-page')).to.equal(true);
            });
            expect(form.view.html.querySelector('[role="page"]')).to.equal(
                null
            );
        });

        it('gives a repeat clone added after init data-page', () => {
            const form = loadForm('repeat-only-pages.xml');
            form.init();

            form.repeats.add(form.view.html.querySelector('.or-repeat-info'));

            const repeats = form.view.html.querySelectorAll('.or-repeat');
            expect(repeats.length).to.equal(2);
            repeats.forEach((repeat) => {
                expect(repeat.hasAttribute('data-page')).to.equal(true);
                expect(repeat.hasAttribute('role')).to.equal(false);
            });
        });
    });

    describe('Flip to page on multipages form', () => {
        it('flip to second page', () => {
            const form = loadForm('pages-comment.xml');
            form.init();

            const currentPage = form.pages.current;
            const pageTwoTextAreaHiddenComment = form.view.html.querySelector(
                '[data-for="/data/item2"]'
            );
            const pageComment = form.view.html
                .querySelector('input[name="/data/item2"]')
                .closest('[data-page]');
            const pageTwoTextAreaCommentAncestor =
                pageTwoTextAreaHiddenComment.closest('[role="comment"]');

            form.pages.flipToPageContaining([pageTwoTextAreaCommentAncestor]);
            expect(currentPage).not.to.equal(form.pages.current);
            expect(pageComment).to.equal(form.pages.current);
        });
    });

    describe('_focusOnFirstQuestion', () => {
        /** @type {import('sinon').SinonSandbox} */
        let sandbox;

        beforeEach(() => {
            sandbox = sinon.createSandbox();
        });

        afterEach(() => {
            sandbox.restore();
        });

        it('does not call focus() on field-list group page element', () => {
            const form = loadForm('groups-pages.xml');
            form.init();

            const fieldListPage = form.view.html.querySelector(
                '.or-appearance-field-list'
            );
            const focusSpy = sandbox.spy(fieldListPage, 'focus');

            form.pages.flipToPageContaining([fieldListPage]);

            expect(focusSpy).not.to.have.been.called;
        });

        it('calls focus() on non-field-list page element', () => {
            const form = loadForm('groups-pages.xml');
            form.init();

            // Flip to a field-list page first so the non-field-list target
            // is not the current page when the spy is set up
            const fieldListPage = form.view.html.querySelector(
                '.or-appearance-field-list'
            );
            form.pages.flipToPageContaining([fieldListPage]);

            const questionPage = form.view.html.querySelector(
                '.question[data-page]'
            );
            const focusSpy = sandbox.spy(questionPage, 'focus');

            form.pages.flipToPageContaining([questionPage]);

            expect(focusSpy).to.have.been.called;
        });
    });

    describe('OC-27867: _flipTo tabindex on initial page', () => {
        it('does not make a field-list group the first page tap-focusable', () => {
            const form = loadForm('field-list-first-page.xml');
            form.init();

            const firstPage = form.pages.current;

            expect(
                firstPage.classList.contains('or-appearance-field-list')
            ).to.equal(true);
            expect(firstPage.hasAttribute('tabindex')).to.equal(false);
        });

        it('still makes a non-field-list first page tap-focusable', () => {
            const form = loadForm('groups-pages.xml');
            form.init();

            const firstPage = form.pages.current;

            expect(
                firstPage.classList.contains('or-appearance-field-list')
            ).to.equal(false);
            expect(firstPage.getAttribute('tabindex')).to.equal('-1');
        });
    });

    describe('OC-29480: footer page buttons', () => {
        const initWithFooter = (file) => {
            const form = loadForm(file);
            const footer = document.createElement('section');
            footer.className = 'form-footer';
            footer.innerHTML =
                '<button type="button" class="btn next-page disabled"></button>' +
                '<button type="button" class="btn previous-page disabled"></button>' +
                '<button type="button" class="btn first-page disabled"></button>' +
                '<button type="button" class="btn last-page disabled"></button>';
            form.view.html.parentNode.append(footer);
            form.init();

            return { form, footer };
        };
        const btn = (footer, c) => footer.querySelector(`.${c}`);

        it('does not give Next a positive tabindex', () => {
            const { footer } = initWithFooter('groups-pages.xml');

            expect(btn(footer, 'next-page').hasAttribute('tabindex')).to.equal(
                false
            );
        });

        it('calls _next once when an enabled Next is clicked', () => {
            const { form, footer } = initWithFooter('groups-pages.xml');
            const spy = sinon.spy(form.pages, '_next');

            btn(footer, 'next-page').click();

            expect(spy).to.have.been.calledOnce;
            spy.restore();
        });
    });

    describe('OC-29555: adding a repeat page with an empty reason for change', () => {
        /** @type {import('sinon').SinonSandbox} */
        let sandbox;
        /** @type {HTMLElement} */
        let footer;

        // The reasons module is a singleton: start and end each test without
        // its section and fields.
        const resetReasons = () => {
            if (reasons._section) {
                reasons._section.remove();
            }
            reasons._section = null;
            reasons.fields = [];
            reasons.numbers = [];
        };

        beforeEach(() => {
            sandbox = sinon.createSandbox();
            resetReasons();
            // The reasons section goes before the first .form-footer in the document.
            footer = document.createElement('section');
            footer.className = 'form-footer';
            document.body.prepend(footer);
        });

        afterEach(() => {
            resetReasons();
            footer.remove();
            sandbox.restore();
        });

        // An error here is uncaught (it is thrown in an event listener),
        // so mocha fails this test if the handler throws.
        it('marks the empty reason invalid, updates the buttons and flips without an error', () => {
            const form = loadForm('repeat-only-pages.xml');
            form.init();
            reasons.addField(
                form.view.html.querySelector('.or-repeat .question')
            );
            const reasonItem = reasons.section.querySelector(
                '.reason-for-change__item'
            );
            const toggleSpy = sandbox.spy(form.pages, '_toggleButtons');

            expect(reasonItem.classList.contains('invalid')).to.equal(false);

            form.view.html
                .querySelector(
                    '.or-repeat-info[data-name="/data/rep"] .add-repeat-btn'
                )
                .click();

            const repeats = form.view.html.querySelectorAll('.or-repeat');
            expect(reasonItem.classList.contains('invalid')).to.equal(true);
            expect(toggleSpy).to.have.been.called;
            expect(repeats.length).to.equal(2);
            expect(form.pages.current).to.equal(repeats[1]);
        });
    });

    // TODO: this should be in toc.spec.js, but the functionality is not
    // implemented there either, and it may be confusing to test functionality
    // of one module in the test module for another.
    describe('Table of contents page navigation', () => {
        it('navigates to a page by table of contents', () => {
            const form = loadForm('widgets_on_pages.xml');
            const tocList = document.createElement('ol');

            tocList.classList.add('pages-toc__list');

            form.view.html.append(tocList);
            form.init();

            const question = form.view.html.querySelectorAll('.question')[2];

            expect(question.classList.contains('current')).to.equal(false);

            const tocLink = tocList.querySelector('li[tocid="3"] a');

            tocLink.click();

            expect(question.classList.contains('current')).to.equal(true);
        });
    });
});
