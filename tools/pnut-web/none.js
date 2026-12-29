// Stand-in for Node modules the browser build never reaches (child_process: only --cache-verify uses it).
module.exports = { spawnSync() { throw new Error('not available in the browser build'); } };
