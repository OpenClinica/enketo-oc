import pageModule from 'enketo-core/src/js/page';
import events from 'enketo-core/src/js/event';
import $ from 'jquery';
import settings from './settings';
import gui from './gui';
import announce from './announce';
import { t } from './translator';

// Announce "Page N of M" on a page change (focus is left as it is). The listener is added
// after init, so the flip to the first page at load is not announced.
// If Next leaves a page with invalid questions, their count is part of the same message:
// VoiceOver + Safari did not speak a count written just before the position (OC-29991).
const { init } = pageModule;
pageModule.init = function () {
    init.call(this);
    if (this.active) {
        this.form.view.html.addEventListener(events.PageFlip().type, () => {
            const position = t('form.pages.position', {
                current: this._getCurrentIndex() + 1,
                total: this.activePages.length,
            });
            announce(
                this._invalidMessage
                    ? `${position}. ${this._invalidMessage}`
                    : position
            );
        });
    }
};

// Mirror the disabled class of the page buttons in aria-disabled, so assistive
// technology reports them as unavailable. The buttons keep no disabled property,
// so they stay focusable.
const { _toggleButtons } = pageModule;
pageModule._toggleButtons = function (...args) {
    _toggleButtons.apply(this, args);
    [this.$btnFirst, this.$btnPrev, this.$btnNext, this.$btnLast].forEach(
        ($btn) =>
            $btn.attr(
                'aria-disabled',
                $btn.hasClass('disabled') ? 'true' : null
            )
    );
};

// We don't use the original call, because OC only wants to (sometimes) block strict validation (not regular non-strict)
pageModule._next = function () {
    const that = this;

    this.form.validateContent($(this.current)).then((valid) => {
        const currentIndex = that._getCurrentIndex();
        const next = that._getNext(currentIndex);
        const newIndex = currentIndex + 1;

        if (!valid && !next) {
            that.form.announceInvalid(that.current);
        }

        if (next) {
            if (valid) {
                that._flipTo(next, newIndex);
            }

            // for strict-validation navigation-blocking, we ignore some errors (compared to Enketo Core module)
            if (!valid && settings.strictViolationSelector) {
                const strictViolations =
                    that.current.matches(settings.strictViolationSelector) ||
                    !!that.current.querySelector(
                        settings.strictViolationSelector
                    );

                if (
                    !strictViolations ||
                    !settings.strictViolationBlocksNavigation
                ) {
                    // The PageFlip listener announces this text with the page position.
                    that._invalidMessage = that.form.getInvalidMessage(
                        that.current
                    );
                    that._flipTo(next, newIndex);
                    that._invalidMessage = '';
                    // return newIndex;

                    valid = true;
                } else {
                    that.form.announceInvalid(that.current);
                    gui.alertStrictBlock();
                }
            }
        }

        return valid;
    });
};
