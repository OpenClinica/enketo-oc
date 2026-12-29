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
        });

        afterEach(() => {
            $(fakeInput).timepicker('remove');
            question.remove();
        });

        it('set by the form does not fill in the current time', () => {
            control.dispatchEvent(events.ApplyFocus());

            expect(document.activeElement).to.equal(fakeInput);
            expect(fakeInput.value).to.equal('');
            expect(control.onchange.callCount).to.equal(0);
        });

        it('set by the form keeps the current time for a later click by the user', () => {
            control.dispatchEvent(events.ApplyFocus());
            document.body.dispatchEvent(
                new MouseEvent('mousedown', { bubbles: true })
            );
            // A click also works when the browser window is not active (CI). focus() does not.
            fakeInput.click();

            expect(fakeInput.value).not.to.equal('');
            expect(control.value).not.to.equal('');
        });
    });
});
