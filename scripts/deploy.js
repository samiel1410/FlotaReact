#!/usr/bin/env node
/**
 * Despliegue de FrontReact multiplataforma (Windows, macOS y Linux).
 *
 * Uso:
 *   npm run deploy                      → build + copia php/ + commit + push
 *   DEPLOY_DRY_RUN=1 npm run deploy     → valida todo sin escribir en el remoto
 */

import { execSync, spawnSync } from 'child_process';
import { existsSync, readFileSync, readdirSync, statSync, unlinkSync, writeFileSync } from 'fs';
import { dirname, join } from 'path';
import { fileURLToPath } from 'url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DRY_RUN = process.env.DEPLOY_DRY_RUN === '1' || process.argv.includes('--dry-run');
const mensaje = `Deploy automático (${new Date().toLocaleString('es-EC', { hour12: false })})`;

function run(command) {
    const result = spawnSync(command, { cwd: root, stdio: 'inherit', shell: true });
    return result.status === 0;
}

// Evita dos deploys simultáneos: si dos builds escriben dist/ a la vez, el
// index.html de uno puede quedar apuntando a chunks que el otro borró y la
// app en producción responde con el fallback HTML (la página "no carga").
const lockPath = join(root, '.deploy.lock');
if (existsSync(lockPath)) {
    const edadMinutos = (Date.now() - statSync(lockPath).mtimeMs) / 60000;
    if (edadMinutos < 15) {
        console.error(`❌ Hay otro deploy en curso (lock creado hace ${edadMinutos.toFixed(1)} min).`);
        console.error('   Espera a que termine. Si estás seguro de que no hay otro proceso, elimina .deploy.lock y reintenta.');
        process.exit(1);
    }
    unlinkSync(lockPath);
}
writeFileSync(lockPath, `pid=${process.pid}\nstart=${new Date().toISOString()}\n`);
const liberarLock = () => {
    try {
        if (existsSync(lockPath)) unlinkSync(lockPath);
    } catch (e) {
        // El lock es best-effort: no debe romper el deploy al salir.
    }
};
process.on('exit', liberarLock);
process.on('SIGINT', () => { liberarLock(); process.exit(130); });
process.on('SIGTERM', () => { liberarLock(); process.exit(143); });

/**
 * Verifica que todos los assets que referencia el build existan en dist/.
 * Los chunks perezosos (DespachoViajesPage, CobrosPage, etc.) se referencian
 * desde el JS compilado, no solo desde index.html.
 */
function verificarAssets() {
    const distDir = join(root, 'dist');
    const assetsDir = join(distDir, 'assets');
    if (!existsSync(join(distDir, 'index.html')) || !existsSync(assetsDir)) {
        console.error('❌ dist/ no tiene index.html o assets/.');
        return false;
    }

    const existentes = new Set(readdirSync(assetsDir));
    const referenciados = new Set();

    const indexHtml = readFileSync(join(distDir, 'index.html'), 'utf8');
    for (const match of indexHtml.matchAll(/(?:src|href)="\/?(assets\/[^"?#]+)"/g)) {
        referenciados.add(match[1].replace(/^assets\//, ''));
    }

    for (const archivo of existentes) {
        if (!/\.(js|css)$/.test(archivo)) continue;
        const contenido = readFileSync(join(assetsDir, archivo), 'utf8');
        for (const match of contenido.matchAll(/assets\/([A-Za-z0-9_.-]+\.(?:js|css))/g)) {
            referenciados.add(match[1]);
        }
    }

    const faltantes = [...referenciados].filter((asset) => !existentes.has(asset));
    if (faltantes.length > 0) {
        console.error('❌ dist/ está inconsistente: el build referencia archivos que no existen:');
        faltantes.slice(0, 10).forEach((asset) => console.error(`   - assets/${asset}`));
        console.error('   No se publica para no dejar la app apuntando a chunks borrados.');
        return false;
    }

    console.log(`✅ Integridad de dist/ OK (${existentes.size} archivos en assets/).`);
    return true;
}

console.log('🚀 Desplegando FrontReact...');

console.log('\n[1/5] Ejecutando pruebas (npm test)...');
if (!run('npm test')) {
    console.error('❌ ERROR: Las pruebas fallaron. No se despliega nada.');
    process.exit(1);
}

console.log('\n[2/5] Compilando (vite build)...');
if (!run('npm run build')) {
    console.error('❌ ERROR: Falló la compilación. Revisa el log de vite.');
    console.error('   Si el error menciona un binding nativo (rolldown/esbuild), ejecuta: npm install');
    process.exit(1);
}

console.log('\n[3/5] Copiando php/ y public/ a dist/...');
if (!run('node scripts/copy-php.js')) {
    console.error('❌ ERROR: Falló la copia de php/.');
    process.exit(1);
}

console.log('\n[3.5/5] Verificando integridad de dist/...');
if (!verificarAssets()) {
    process.exit(1);
}

console.log('\n[4/5] Sincronizando con Git...');
if (!DRY_RUN && !run('git add .')) {
    console.error('❌ ERROR: No se pudieron preparar los cambios de Git.');
    process.exit(1);
}

const status = execSync('git status --porcelain', { cwd: root, encoding: 'utf8' }).trim();
if (DRY_RUN) {
    console.log(`[dry-run] ${status.length > 0 ? 'Hay cambios pendientes de commit.' : 'Sin cambios pendientes.'}`);
} else if (status.length > 0) {
    if (!run(`git commit -m "${mensaje}"`)) {
        console.error('❌ ERROR: No se pudo crear el commit.');
        process.exit(1);
    }
} else {
    console.log('ℹ️  Sin cambios nuevos: se omite el commit.');
}

console.log('\n[5/5] Subiendo al repositorio...');
if (!run(DRY_RUN ? 'git push --dry-run' : 'git push')) {
    console.error('❌ ERROR: No se pudo subir al repositorio Git.');
    process.exit(1);
}

console.log(DRY_RUN ? '\n✔ Simulación completada (nada subido).' : '\n✅ FrontReact desplegado correctamente.');
