import $ from 'jquery';
import events from '../../src/js/event';
import { initTimeLocalization } from '../../src/js/format';
import Timepicker from '../../src/widget/time/timepicker-extended';
import { runAllCommonWidgetTests } from '../helpers/test-widget';

const FORM = `
    <form class="or">
        <label class="question">
            <input name="/data/time" type="time" data-type-xml="time" value="" />
        </label>
    </form>`;

describe('timepicker widget', () => {
    /** @type {import('sinon').SinonSandbox} */
    let sandbox;

    /** @type {Function} */
    let teardownTimeLocalization;

    beforeEach(() => {
        sandbox = sinon.createSandbox();

        const languages = ['nl'];

        sandbox.stub(navigator, 'languages').get(() => languages);
        teardownTimeLocalization = initTimeLocalization();
    });

    afterEach(() => {
        teardownTimeLocalization();
        sandbox.restore();
    });

    runAllCommonWidgetTests(Timepicker, FORM, '13:23');

    describe('manual input without Enter', () => {
        it(`is propagated correctly`, () => {
            const fragment = document
                .createRange()
                .createContextualFragment(FORM);
            const control = fragment.querySelector('input');
            // Note: time zone information is added outside of the widget (in the model)
            const newVal = '14:01';
            const timepicker = new Timepicker(control);
            const fakeInput = timepicker.element
                .closest('.question')
                .querySelector('.widget input');
            const input = timepicker.element
                .closest('.question')
                .querySelector('input[type="time"]');

            input.onchange = sinon.stub().callsFake(() => {});

            // add manual value to fake input
            fakeInput.value = newVal;
            fakeInput.dispatchEvent(new Event('change'));

            expect(input.value).to.equal(newVal);
            expect(input.onchange.callCount).to.equal(1);

            // reset value in fake input manually
            fakeInput.value = '';
            fakeInput.dispatchEvent(new Event('change'));

            expect(input.value).to.equal('');
        });
    });

    describe('focus on an empty input', () => {
        let question;
        let control;
        let fakeInput;

        beforeEach(() => {
            const fragment = document
                .createRange()
                .createContextualFragment(FORM);
            question = fragment.querySelector('form');
            document.body.append(question);
            control = question.querySelector('input');
            // eslint-disable-next-line no-new
            new Timepicker(control);
            fakeInput = question.querySelector('.widget input');
            control.onchange = sinon.stub();

            // focus() fires no focus event when the browser window is not active (CI): send it then.
            let fired;
            question.addEventListener(
                'focus',
                () => {
                    fired = true;
                },
                true
            );
            fakeInput.focus = () => {
                fired = false;
                HTMLElement.prototype.focus.call(fakeInput);
                if (!fired) {
                    fakeInput.dispatchEvent(new FocusEvent('focus'));
                }
            };
        });

        afterEach(() => {
            $(fakeInput).timepicker('remove');
            question.remove();
        });

        const expectEmptyAndClosed = () => {
            expect(fakeInput.value).to.equal('');
            expect(control.onchange.callCount).to.equal(0);
            expect($(fakeInput).data('timepicker').isOpen).to.equal(false);
        };

        const expectFilledIn = () => {
            expect(fakeInput.value).not.to.equal('');
            expect(control.value).not.to.equal('');
        };

        it('by the user fills in the current time', () => {
            fakeInput.focus();

            expectFilledIn();
        });

        it('by the form leaves the field empty, and the first click by the user fills in the current time', () => {
            control.dispatchEvent(events.ApplyFocus());

            expect(document.activeElement).to.equal(fakeInput);
            expectEmptyAndClosed();

            fakeInput.click();

            expectFilledIn();
        });

        it('by the form closes a picker that is still open, so that a click fills in the current time', () => {
            fakeInput.focus();
            // the strict check reverts the value
            $(fakeInput).timepicker('setTime', '');
            control.dispatchEvent(events.ApplyFocus());
            expect($(fakeInput).data('timepicker').isOpen).to.equal(false);

            fakeInput.click();

            expectFilledIn();
        });

        it('by the form while the window is not active leaves the field empty when the window becomes active', () => {
            // Focus moves, but the event comes when the window becomes active.
            fakeInput.focus = () => {
                const hold = (event) => event.stopImmediatePropagation();
                window.addEventListener('focus', hold, true);
                HTMLElement.prototype.focus.call(fakeInput);
                window.removeEventListener('focus', hold, true);
            };
            control.dispatchEvent(events.ApplyFocus());
            expect(document.activeElement).to.equal(fakeInput);
            fakeInput.dispatchEvent(new FocusEvent('focus'));

            expectEmptyAndClosed();
        });

        it('by the user fills in the current time when the form could not focus the hidden field before', () => {
            question.style.display = 'none';
            fakeInput.focus = HTMLElement.prototype.focus;
            control.dispatchEvent(events.ApplyFocus());
            expect(document.activeElement).not.to.equal(fakeInput);
            question.style.display = '';
            fakeInput.dispatchEvent(new FocusEvent('focus'));

            expectFilledIn();
        });

        it('by the return to the window leaves the field empty', () => {
            control.dispatchEvent(events.ApplyFocus());
            // The user leaves the window: the field gets blur, but stays the active element.
            fakeInput.dispatchEvent(new FocusEvent('blur'));
            expect(document.activeElement).to.equal(fakeInput);
            fakeInput.dispatchEvent(new FocusEvent('focus'));

            expectEmptyAndClosed();
        });

        it('by the user, after the form set it and the user left the field, fills in the current time', () => {
            control.dispatchEvent(events.ApplyFocus());
            fakeInput.blur();
            fakeInput.dispatchEvent(new FocusEvent('blur'));
            fakeInput.focus();

            expectFilledIn();
        });
    });
});
