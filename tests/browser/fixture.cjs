exports.script = require('child_process').execFileSync('python3', [
  '-c', 'import configure as c; print(c.userscript(c.load(c.EXAMPLE)))'
], {encoding:'utf8',cwd:require('path').resolve(__dirname,'../..')});
