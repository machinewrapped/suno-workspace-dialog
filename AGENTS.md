# Repository workflow

Keep changes local while the owner live-tests them. Do not push commits, tags or releases until the owner explicitly authorizes that push after testing. Automated test passes alone do not constitute owner live-test approval.

Provide an updated local ZIP for live testing. Preserve the native List view when changing Grid presentation.

Use npm run build for live testing. It appends .1 to the current release version in the packaged manifest, labels the add-on Test, and writes to dist/test/. Rebuilds keep that test version until the next approved release. For an owner-approved release, bump the version in the manifest, package.json, and package-lock.json, then use npm run build:release. That command preserves existing release ZIPs.
