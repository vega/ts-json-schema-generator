module.exports = class OmitDependabot {
    name = "omit-dependabot";

    apply(auto) {
        auto.hooks.onCreateChangelog.tap(this.name, (changelog) => {
            changelog.hooks.renderChangelogAuthor.tap(this.name, ({ username, name }) => {
                if (username === "dependabot[bot]" || name === "dependabot[bot]") {
                    return "";
                }
            });
        });
    }
};
