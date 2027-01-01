import { isUntouched } from '../../public/js/src/module/controller-webform-oc';
import FieldSubmissionQueue from '../../public/js/src/module/field-submission-queue';

describe('Untouched form decision on close (OC-29584)', () => {
    let queue;
    let finishSubmission;

    beforeEach(() => {
        queue = new FieldSubmissionQueue();
        queue.enable();
        queue._submitOne = () =>
            new Promise((resolve) => {
                finishSubmission = () => {
                    queue.submittedCounter += 1;
                    resolve(201);
                };
            });
    });

    afterEach(() => {
        queue._clearSubmissionInterval();
    });

    it('is untouched when nothing was entered', () => {
        expect(isUntouched('single', queue, [])).to.equal(true);
    });

    it('is not untouched while the first submission is still being sent', async () => {
        queue.addFieldSubmission('/a/b', '<b>1</b>', 'abc');
        const submitted = queue.submitAll();

        expect(Object.keys(queue.get()).length).to.equal(0);
        expect(queue.submittedCounter).to.equal(0);
        expect(isUntouched('single', queue, [])).to.equal(false);

        finishSubmission();
        await submitted;
        expect(isUntouched('single', queue, [])).to.equal(false);
    });

    it('is not untouched while the first submission is still being prepared', () => {
        expect(isUntouched('single', queue, [Promise.resolve()])).to.equal(
            false
        );
    });

    it('is never untouched when editing a record', () => {
        expect(isUntouched('edit', queue, [])).to.equal(false);
    });
});
