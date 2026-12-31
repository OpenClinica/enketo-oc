import $ from 'jquery';
import Widget from '../../js/widget';
import support from '../../js/support';
import { time as timeFormat } from '../../js/format';
import types from '../../js/types';
import events from '../../js/event';
import './timepicker';
import '../../js/dropdown.jquery';

/**
 * @augments Widget
 */
class TimepickerExtended extends Widget {
    /**
     * @type {string}
     * @return {string} The selector the widget should activated on.
     */
    static get selector() {
        return '.question input[type="time"]:not([readonly])';
    }

    /**
     * @return {boolean} Whether additional condition to instantiate the widget is met.
     */
    static condition() {
        return !support.touch || !support.inputTypes.time;
    }

    _init() {
        const fragment = document.createRange().createContextualFragment(
            `<div class="widget timepicker">
                <input class="ignore timepicker-default" type="text" placeholder="hh:mm" />
            </div>`
        );
        fragment.querySelector('.widget').append(this.resetButtonHtml);
        this.element.classList.add('hide');
        this.element.before(fragment);

        const resetBtn = this.question.querySelector('.widget > .btn-reset');
        this.fakeTimeI = this.question.querySelector('.widget > input');

        // The picker opens on focus and fills in the current time in an empty input. That must
        // not happen when the form sets the focus, or when the browser gives focus back
        // because the user returns to the window. Added before the listeners of the picker.
        let ignoreFocus = false;
        this.fakeTimeI.addEventListener('focus', (event) => {
            if (ignoreFocus) {
                event.stopImmediatePropagation();
            }
            ignoreFocus = false;
        });
        this.fakeTimeI.addEventListener('blur', () => {
            // The input stays the active element when the window loses focus.
            ignoreFocus = document.activeElement === this.fakeTimeI;
        });

        $(this.fakeTimeI).timepicker({
            showMeridian: timeFormat.hour12,
            meridianNotation: {
                am: timeFormat.amNotation,
                pm: timeFormat.pmNotation,
            },
        });

        // using setTime ensures that the fakeInput shows the meridan when needed
        this.value = this.originalInputValue;

        this.fakeTimeI.addEventListener('change', () => {
            const modified = timeFormat.hour12
                ? types.time.convertMeridian(this.value)
                : this.value;
            this.originalInputValue = modified;
        });

        // reset button
        resetBtn.addEventListener('click', this._reset.bind(this));

        // handle original input focus
        this.element.addEventListener(events.ApplyFocus().type, () => {
            // An open picker ignores a click, so the user's click could not fill in the time.
            $(this.fakeTimeI).timepicker('hideWidget');
            ignoreFocus = true;
            this.fakeTimeI.focus();
            if (document.activeElement !== this.fakeTimeI) {
                // A hidden input takes no focus.
                ignoreFocus = false;
            }
        });
    }

    /**
     * Resets widget
     */
    _reset() {
        const ev = this.originalInputValue ? events.Change() : null;
        if (ev || this.value) {
            this.value = '';
            // this.originalInputValue = '';
            this.fakeTimeI.dispatchEvent(ev);
        }
    }

    /**
     * Updates widget
     */
    update() {
        if (this.fakeTimeI) {
            const $fakeTimeInput = $(this.fakeTimeI);

            if (this.element.value !== this.value) {
                $fakeTimeInput.timepicker('setTime', this.element.value);
            }

            $fakeTimeInput.timepicker('updateLocalization');
        }
    }

    /**
     * @type {string}
     */
    get value() {
        return this.fakeTimeI.value;
    }

    set value(value) {
        $(this.fakeTimeI).timepicker('setTime', value);
    }
}

export default TimepickerExtended;
