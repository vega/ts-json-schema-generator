/**
 * Maintainers decide major releases, with the `major` label on a pull request. A `!` in a title only tells reviewers
 * to look closer: without the label, it and a `BREAKING CHANGE` footer count as their `feat` or `fix`.
 *
 * Must come after `conventional-commits` in `.autorc.json`, which adds the label that this takes away.
 */
module.exports = class MajorByLabel {
    name = "major-by-label";

    apply(auto) {
        auto.hooks.onCreateLogParse.tap(this.name, (logParse) => {
            logParse.hooks.parseCommit.tapPromise(this.name, async (commit) => {
                const [major] = auto.semVerLabels.get("major");
                if (!commit.labels.includes(major)) {
                    return commit;
                }

                const labels = commit.pullRequest ? await auto.git.getLabels(commit.pullRequest.number) : [];
                if (labels.includes(major)) {
                    return commit;
                }

                const [bump] = auto.semVerLabels.get(commit.subject.startsWith("feat") ? "minor" : "patch");
                commit.labels = commit.labels.map((label) => (label === major ? bump : label));

                return commit;
            });
        });
    }
};
