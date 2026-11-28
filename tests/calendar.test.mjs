import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, cpSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';

// Hugo real, plantillas reales y eventos temporales: no toca content/ ni public/.
const project = fileURLToPath(new URL('../', import.meta.url));
function build(events, check) {
  const dir = mkdtempSync(join(tmpdir(), 'turina-calendar-test-'));
  try {
    for (const folder of ['content/events', 'layouts/events', 'layouts/_default']) mkdirSync(join(dir, folder), { recursive: true });
    cpSync(join(project, 'layouts/partials'), join(dir, 'layouts/partials'), { recursive: true });
    cpSync(join(project, 'layouts/events/list.calendar.ics'), join(dir, 'layouts/events/list.calendar.ics'));
    writeFileSync(join(dir, 'layouts/_default/list.html'), '{{ .Title }}');
    writeFileSync(join(dir, 'layouts/_default/single.html'), '{{ partial "jsonld-event.html" . }}');
    writeFileSync(join(dir, 'hugo.toml'), `baseURL = "https://calendar.test/"
title = "Prueba"
buildFuture = true
[params.events]
timeZone = "Europe/Madrid"
[mediaTypes."text/calendar"]
suffixes = ["ics"]
[outputFormats.Calendar]
mediaType = "text/calendar"
baseName = "calendar"
isPlainText = true
`);
    writeFileSync(join(dir, 'content/events/_index.md'), '+++\ntitle = "Calendario"\noutputs = ["HTML", "Calendar"]\n+++');
    for (const [name, date, time] of events) writeFileSync(join(dir, `content/events/${name}.md`), `+++\ntitle = "${name}"\ndate = ${date}\ntime = "${time}"\n+++\n`);
    const result = spawnSync('hugo', ['--source', dir], { encoding: 'utf8' });
    check(result, join(dir, 'public'));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
test('finales reales, UTC, verano/invierno, medianoche y datos estructurados coherentes', () => {
  const cases = [
    ['winter', '2030-12-10', '18:00 – 20:30', '20301210T170000Z', '20301210T193000Z'],
    ['summer', '2030-07-10', '18:00 - 20:30', '20300710T160000Z', '20300710T183000Z'],
    ['ampm', '2030-12-10', '6:00 PM — 8:30 PM', '20301210T170000Z', '20301210T193000Z'],
    ['night', '2030-12-10', '23:00 a 01:30', '20301210T220000Z', '20301211T003000Z'],
    ['spring', '2030-03-31', '01:30 – 03:30', '20300331T003000Z', '20300331T013000Z'],
    ['autumn', '2030-10-27', '01:30 – 03:30', '20301026T233000Z', '20301027T023000Z'],
    ['fallback', '2030-12-10', '18:00', '20301210T170000Z', '20301210T190000Z'],
    ['timestamp', '2030-12-10T09:00:00+01:00', '18:00 – 20:30', '20301210T170000Z', '20301210T193000Z'],
    ['allday', '2030-12-10', '', '20301210', null]
  ];
  build(cases, (result, output) => {
    assert.equal(result.status, 0, result.stdout + result.stderr);
    const raw = readFileSync(join(output, 'events/calendar.ics'), 'utf8');
    assert.ok(raw.endsWith('\r\n'));
    assert.ok(!raw.replaceAll('\r\n', '').includes('\n'));
    const calendar = raw.replace(/\r\n[ \t]/g, '');
    for (const [name, , , start, end] of cases) {
      // La búsqueda por título evita depender del orden de Hugo en fechas iguales.
      const block = calendar.split('BEGIN:VEVENT').find(s => s.includes(`SUMMARY:${name}\r\n`));
      assert.ok(block, name);
      assert.ok(block.includes(`${end ? 'DTSTART:' : 'DTSTART;VALUE=DATE:'}${start}\r\n`), name);
      if (end) assert.ok(block.includes(`DTEND:${end}\r\n`), name);
      else assert.ok(!block.includes('DTEND'));
      const html = readFileSync(join(output, `events/${name}/index.html`), 'utf8');
      const json = JSON.parse(html.match(/<script[^>]*>([\s\S]*?)<\/script>/)[1]);
      if (end) {
        const icsFormat = date => new Date(date).toISOString().replace(/[-:]/g, '').replace('.000', '');
        assert.equal(icsFormat(json.startDate), start);
        assert.equal(icsFormat(json.endDate), end);
      } else assert.equal(json.startDate, '2030-12-10');
    }
  });
});
test('un final inválido o una hora inexistente no se exportan silenciosamente', () => {
  for (const time of ['18:00 – 25:30', '18:00 – pendiente', '18:00 – 20:30 basura', '02:30 – 04:00']) {
    build([['invalid', '2030-03-31', time]], result => { assert.notEqual(result.status, 0, time); assert.match(result.stdout + result.stderr, /Hora (final inválida|inexistente)/); });
  }
});
