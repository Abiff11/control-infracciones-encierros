// Ejecutar exclusivamente en un runner desechable de la rama de remediación.
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

const root = process.cwd();
const backend = 'backend/infracciones-api';
const frontend = 'frontend/infracciones-web';
const output = process.env.H05_SECURITY_EVIDENCE;
assert(process.env.CI === 'true' && process.env.GITHUB_ACTIONS === 'true');
assert(process.env.GITHUB_REF === 'refs/heads/chore/h05-seguridad-qa-final');
assert(output, 'Falta directorio de evidencia');
assert(process.version.startsWith('v22.'), 'Se requiere Node 22');
mkdirSync(output, { recursive: true });

function run(command, args, dir = root, capture = false, allowFailure = false) {
  const result = spawnSync(command, args, {
    cwd: dir,
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
    env: { ...process.env, npm_config_engine_strict: 'true' },
  });
  if (result.error) throw result.error;
  if (result.status !== 0 && !allowFailure) {
    throw new Error(command + ' ' + args.join(' ') + ' exit=' + result.status);
  }
  return result.stdout ?? '';
}

function version(name, range, dir) {
  const data = JSON.parse(run('npm', ['view', name + '@' + range, 'version', '--json'], dir, true));
  const versions = (Array.isArray(data) ? data : [data]).filter((v) => /^\d+\.\d+\.\d+$/.test(v));
  assert(versions.length, 'Sin version estable: ' + name + ' ' + range);
  versions.sort((a, b) => {
    const x = a.split('.').map(Number);
    const y = b.split('.').map(Number);
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
  const selected = versions.at(-1);
  console.log('VERSION_CANDIDATA', name, selected);
  return selected;
}

function manifest(dir, change) {
  const file = join(dir, 'package.json');
  const value = JSON.parse(readFileSync(file, 'utf8'));
  change(value, (name, range) => version(name, range, dir));
  writeFileSync(file, JSON.stringify(value, null, 2) + '\n');
}

function audit(dir, label) {
  const results = {};
  for (const [mode, flags] of [['runtime', ['--omit=dev']], ['full', []]]) {
    const raw = run('npm', ['audit', '--json', ...flags], dir, true, true);
    const value = JSON.parse(raw);
    assert(value.metadata?.vulnerabilities, 'No se obtuvo auditoria valida');
    assert(!value.error, 'Error del registro de auditoria');
    writeFileSync(join(output, label + '-' + dir.split('/')[0] + '-' + mode + '.json'), JSON.stringify(value, null, 2));
    results[mode] = value.metadata.vulnerabilities;
  }
  return results;
}

function assertAudit(before, after) {
  for (const mode of ['runtime', 'full']) {
    assert(after[mode].critical === 0 && after[mode].high === 0, 'Vulnerabilidad alta/critica');
    assert(after[mode].moderate <= before[mode].moderate, 'Aumento de moderadas');
    assert(after[mode].low <= before[mode].low, 'Aumento de vulnerabilidades bajas');
  }
}

function validate(dir) {
  run('npm', ['install', '--package-lock-only', '--ignore-scripts', '--no-audit'], dir);
  run('npm', ['ci', '--no-audit'], dir);
  run('npm', ['run', 'build'], dir);
  run('npm', ['run', 'lint'], dir);
  run('npm', dir === backend ? ['test', '--', '--runInBand'] : ['test'], dir);
}

const report = [];
let state = { [backend]: audit(backend, 'baseline'), [frontend]: audit(frontend, 'baseline') };
const allowed = [backend, frontend].flatMap((dir) => [dir + '/package.json', dir + '/package-lock.json']);
const initial = run('git', ['rev-parse', 'HEAD'], root, true).trim();
run('git', ['config', 'user.name', 'H05 Security CI']);
run('git', ['config', 'user.email', 'h05-security-ci@users.noreply.github.com']);
run('git', ['switch', '-c', 'h05-security-candidate']);

function stage(id, message, dirs, edit, requireReduction = true) {
  console.log('H05_STAGE_START', id);
  const parent = run('git', ['rev-parse', 'HEAD'], root, true).trim();
  try {
    edit();
    const after = {};
    for (const dir of dirs) {
      validate(dir);
      after[dir] = audit(dir, id);
      assertAudit(state[dir], after[dir]);
    }
    if (requireReduction) {
      assert(dirs.some((dir) => after[dir].full.moderate < state[dir].full.moderate ||
        after[dir].runtime.moderate < state[dir].runtime.moderate), 'No reduce las alertas moderadas');
    }
    const changed = run('git', ['diff', '--name-only'], root, true).trim().split('\n').filter(Boolean);
    assert(changed.length && changed.every((file) => allowed.includes(file)), 'Cambios fuera del alcance');
    run('git', ['diff', '--check']);
    run('git', ['add', '--', ...changed]);
    run('git', ['commit', '-m', message]);
    for (const dir of dirs) state[dir] = after[dir];
    report.push({ id, status: 'PASS', sha: run('git', ['rev-parse', 'HEAD'], root, true).trim(), audit: after });
  } catch (error) {
    // No se trabaja con datos ni con el checkout local del usuario.
    run('git', ['reset', '--hard', parent]);
    report.push({ id, status: 'BLOCKED', reason: error.message });
    console.log('H05_STAGE_BLOCKED', id, error.message);
  }
  writeFileSync(join(output, 'stages.json'), JSON.stringify(report, null, 2));
}

stage('S1', 'fix(seguridad): corregir dependencias de produccion', [backend], () => {
  manifest(backend, (p, v) => {
    p.overrides['@nestjs/swagger']['js-yaml'] = v('js-yaml', '>5.4.0 <6');
    // UUID 11 conserva CommonJS; el salto desde UUID 8 se valida con ExcelJS.
    p.overrides.exceljs = { ...p.overrides.exceljs, uuid: v('uuid', '>=11.1.1 <12') };
  });
});
if (report.at(-1).status !== 'PASS') {
  stage('S1-parcial', 'fix(seguridad): actualizar js-yaml de Swagger', [backend], () => {
    manifest(backend, (p, v) => {
      p.overrides['@nestjs/swagger']['js-yaml'] = v('js-yaml', '>5.4.0 <6');
    });
  });
}
stage('S2', 'fix(seguridad): corregir fast-uri y terser', [backend], () => {
  manifest(backend, (p, v) => {
    p.overrides['fast-uri'] = v('fast-uri', '>3.1.8 <4');
    p.overrides.terser = v('terser', '>5.51.2 <6');
  });
});
stage('S3', 'chore(seguridad): actualizar herramientas backend compatibles', [backend], () => {
  manifest(backend, (p, v) => {
    for (const [name, range] of [
      ['jest', '>30.4.2 <31'],
      ['@nestjs/cli', '>=11.0.24 <12'],
      ['typescript-eslint', '>8.72.2 <9'],
      ['eslint', '>=10.8.1 <11'],
    ]) p.devDependencies[name] = '^' + v(name, range);
    // No imponer glob/minimatch de otra versión mayor sobre sus consumidores.
  });
});
stage('S4', 'fix(seguridad): actualizar Vitest y validar Vite', [frontend], () => {
  manifest(frontend, (p, v) => {
    p.devDependencies.vitest = '^' + v('vitest', '>=5.1.2 <6');
    p.devDependencies.vite = '^' + v('vite', '>=8.3.8 <9');
  });
});
stage('S5-backend', 'chore(deps): consolidar Dependabot backend compatible', [backend], () => {
  manifest(backend, (p, v) => {
    p.dependencies.pg = '^' + v('pg', '>=8.23.1 <9');
    p.devDependencies['ts-jest'] = '^' + v('ts-jest', '>=29.4.15 <30');
    p.devDependencies.globals = '^' + v('globals', '>=17.14.0 <18');
    p.devDependencies['@types/node'] = '^' + v('@types/node', '>=22.19.20 <23');
  });
}, false);
stage('S5-frontend', 'chore(deps): consolidar Dependabot frontend compatible', [frontend], () => {
  manifest(frontend, (p, v) => {
    const react = v('react', '>=19.3.1 <20');
    p.dependencies.react = '^' + react;
    p.dependencies['react-dom'] = '^' + v('react-dom', react);
    p.devDependencies['@types/react'] = '^' + v('@types/react', '>=19.3.0 <20');
    p.devDependencies['@types/react-dom'] = '^' + v('@types/react-dom', '>=19.2.3 <20');
    p.devDependencies.vite = '^' + v('vite', '>=8.3.8 <9');
    p.devDependencies.eslint = '^' + v('eslint', '>=10.15.0 <11');
    p.devDependencies['@testing-library/react'] = '^' + v('@testing-library/react', '>=16.3.3 <17');
    p.devDependencies['eslint-plugin-react-refresh'] = '^' + v('eslint-plugin-react-refresh', '>=0.5.8 <0.6');
  });
}, false);

for (const dir of [backend, frontend]) {
  run('npm', ['ci', '--no-audit'], dir);
  run('npm', ['run', 'build'], dir);
  run('npm', ['run', 'lint'], dir);
  run('npm', dir === backend ? ['test', '--', '--runInBand'] : ['test'], dir);
  state[dir] = audit(dir, 'final');
  assertAudit(state[dir], state[dir]);
}
const head = run('git', ['rev-parse', 'HEAD'], root, true).trim();
const summary = { initial, head, report, finalAudit: state, node: process.version };
writeFileSync(join(output, 'summary.json'), JSON.stringify(summary, null, 2));
console.log('H05_SECURITY_SUMMARY', JSON.stringify(summary));
if (head !== initial) {
  run('git', ['bundle', 'create', join(output, 'candidate.bundle'), initial + '..refs/heads/h05-security-candidate']);
}
