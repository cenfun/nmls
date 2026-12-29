# Changelog

* 4.0.6
    * resolve pnpm dependencies from the virtual store, including scoped packages and multiple versions of the same package ([#4](https://github.com/cenfun/nmls/pull/4))
    * count shared pnpm packages and linked workspaces only once and include their size in dependency totals
    * exclude a package from its own dependency totals when dependencies form a cycle
    * prevent duplicate dependency groups when listing a package and its aliases together
    * update glob to 15.0.19
    * add regression tests and generate coverage reports with monocart-coverage-reports 3.3.3

* 4.0.5
    * update runtime dependencies: commander to 15.1.0, glob to 15.0.5, and ignore to 7.0.18
    * update development dependencies: eslint to 10.17.0 and eslint-config-plus to 2.1.0

* 4.0.4
    * update dependencies

* 4.0.3
    * update dependencies

* 4.0.2
    * update dependencies

* 4.0.1
    * fixed peerDependencies

* 4.0.0
    * refactor

---

* 3.0.4
    * supported optionalDependencies

* 3.0.3
    * updated deps

* 3.0.2
    * fixed path error

* 3.0.1
    * added size percentage

* 3.0.0
    * support workspace
    * removed useless --module option

---

* 2.0.3
    * fixed color

* 2.0.2
    * fixed absolute path issue for ignore