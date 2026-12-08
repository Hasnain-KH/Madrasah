import { ImportBatch } from '../src/models/ImportBatch.js';
import { authAs, createUser, post } from './helpers.js';

function encodeCsv(lines) {
  return Buffer.from(lines.join('\n'), 'utf8').toString('base64');
}

describe('deployment-safe import previews', () => {
  it('rejects a preview response over 4 MiB before storing the batch', async () => {
    const admin = await createUser({
      name: 'Import Admin',
      email: 'import-size-admin@test.local',
    });
    const token = await authAs(admin);
    const notes = '\0'.repeat(1000);
    const rows = ['admissionNumber,firstName,lastName,fatherName,notes'];

    for (let index = 0; index < 710; index += 1) {
      rows.push(`ADM-LIMIT-${index},First,Last,Father,"${notes}"`);
    }

    const response = await post('/api/imports/preview', token).send({
      type: 'students',
      fileName: 'large-preview.csv',
      contentBase64: encodeCsv(rows),
    });

    expect(response.status).toBe(413);
    expect(response.body.error.message).toMatch(/split the file into smaller batches/i);
    expect(await ImportBatch.countDocuments()).toBe(0);
  });

  it('rejects parent fields longer than the persisted model allows', async () => {
    const admin = await createUser({
      name: 'Parent Import Admin',
      email: 'parent-import-admin@test.local',
    });
    const token = await authAs(admin);
    const contentBase64 = encodeCsv([
      'name,email,phone,relation,address,occupation',
      `${'N'.repeat(121)},parent@example.org,03001234567,Father,City,Teacher`,
    ]);

    const response = await post('/api/imports/preview', token).send({
      type: 'parents',
      fileName: 'parent-import.csv',
      contentBase64,
    });

    expect(response.status).toBe(200);
    expect(response.body.data.rows).toHaveLength(0);
    expect(response.body.data.issues).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: 'name' })]),
    );
  });
});
