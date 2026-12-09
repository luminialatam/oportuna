import assert from 'node:assert/strict';
import { analyzeCompanyWebsite, companyWebsiteProviderFailure, evidenceBackedIdeas, groqWebsiteAnalysisOptions, isPublicWebsiteAddress, shouldRetryWebsiteJsonWithSchema, validateCompanyWebsiteUrl } from '../src/companyWebsiteAnalysis.js';

assert.equal(validateCompanyWebsiteUrl('https://example.org/catalogo'), 'https://example.org/catalogo');
assert.match(companyWebsiteProviderFailure(401).message, /GROQ_API_KEY/);
assert.match(companyWebsiteProviderFailure(429).message, /límite temporal o de cuota/);
assert.match(companyWebsiteProviderFailure(400).message, /GROQ_MODEL/);
assert.equal(companyWebsiteProviderFailure(400, { code: 'model_decommissioned' }).code, 'AI_MODEL_UNAVAILABLE');
assert.equal(companyWebsiteProviderFailure(400, { message: 'Failed to generate JSON.', failedGeneration: 'max completion tokens reached before generating a valid document' }).code, 'AI_OUTPUT_LIMIT');
for (const model of ['openai/gpt-oss-20b', 'openai/gpt-oss-120b']) {
  const options = groqWebsiteAnalysisOptions(model);
  assert.equal(options.include_reasoning, false);
  assert.equal(options.max_completion_tokens, 8192);
  assert.deepEqual(options.response_format, { type: 'json_object' });
  assert.equal('reasoning_format' in options, false);
}
const otherModelOptions = groqWebsiteAnalysisOptions('llama-3.3-70b-versatile');
assert.equal('include_reasoning' in otherModelOptions, false);
assert.equal('reasoning_format' in otherModelOptions, false);
assert.equal(otherModelOptions.max_completion_tokens, 2400);
assert.deepEqual(evidenceBackedIdeas(['Molino coloidal', 'Cosmética natural', 'Industria inventada'], 'Línea de molinos coloidales y cosmética natural'), ['Cosmética natural']);
const strictSchemaOptions = groqWebsiteAnalysisOptions('openai/gpt-oss-20b', true);
assert.equal(strictSchemaOptions.response_format.type, 'json_schema');
assert.equal(strictSchemaOptions.response_format.json_schema.strict, true);
assert.deepEqual(Object.keys(strictSchemaOptions.response_format.json_schema.schema.properties), ['products', 'industries', 'keywords']);
assert.equal(shouldRetryWebsiteJsonWithSchema('openai/gpt-oss-20b', 400, { message: 'Failed to validate JSON. Please adjust your prompt.' }), true);
assert.equal(shouldRetryWebsiteJsonWithSchema('openai/gpt-oss-120b', 400, { message: 'Failed to validate JSON.' }), true);
assert.equal(shouldRetryWebsiteJsonWithSchema('llama-3.3-70b-versatile', 400, { message: 'Failed to validate JSON.' }), false);
assert.equal(shouldRetryWebsiteJsonWithSchema('openai/gpt-oss-20b', 400, { message: 'invalid model' }), false);
assert.deepEqual(
  evidenceBackedIdeas(['Molino coloidal AOC-80X', 'Molino AOC-80X', 'AOC-80X', 'Soluciones', 'Asesoría técnica', 'Prensa de aceite', 'Prensa de aceite'], 'Molino coloidal AOC-80X y prensa de aceite'),
  ['Molino coloidal', 'Prensa de aceite'],
  'model/SKU identifiers and generic phrases are omitted without losing source-backed product families',
);
assert.deepEqual(evidenceBackedIdeas(['molino coloidal', 'molinos coloidales'], 'molino coloidal y molinos coloidales'), ['molino coloidal', 'molinos coloidales'], 'useful singular and plural variants remain distinct');
const manyEvidenceBackedTerms = Array.from({ length: 16 }, (_unused, index) => `producto alimentario ${index + 1}`);
assert.equal(evidenceBackedIdeas(manyEvidenceBackedTerms, manyEvidenceBackedTerms.join(' ')).length, manyEvidenceBackedTerms.length, 'supported results are not silently capped at twelve');
for (const address of [
  'http://example.org',
  'https://localhost/admin',
  'https://service.local/',
  'https://user:password@example.org/',
  'https://example.org:8443/',
  'file:///etc/passwd',
]) assert.throws(() => validateCompanyWebsiteUrl(address));

for (const address of [
  '0.0.0.0', '10.1.2.3', '100.64.0.1', '127.0.0.1', '169.254.169.254',
  '172.16.0.1', '192.168.1.1', '198.18.0.1', '203.0.113.20', '224.0.0.1',
  '::', '::1', 'fc00::1', 'fe80::1', '2001:db8::5', '::ffff:127.0.0.1',
]) assert.equal(isPublicWebsiteAddress(address), false, `${address} must be blocked`);

for (const address of ['8.8.8.8', '1.1.1.1', '2001:4860:4860::8888']) {
  assert.equal(isPublicWebsiteAddress(address), true, `${address} should be public`);
}

for (const address of ['https://127.0.0.1/', 'https://169.254.169.254/latest/meta-data/']) {
  await assert.rejects(analyzeCompanyWebsite(address), (error: unknown) => Boolean(error && typeof error === 'object' && 'status' in error && error.status === 400));
}
const previousBlockFlag = process.env.OPORTUNA_QA_BLOCK_EXTERNAL_APIS;
process.env.OPORTUNA_QA_BLOCK_EXTERNAL_APIS = 'true';
await assert.rejects(analyzeCompanyWebsite('https://example.org'), (error: unknown) => Boolean(error && typeof error === 'object' && 'status' in error && error.status === 503));
if (previousBlockFlag === undefined) delete process.env.OPORTUNA_QA_BLOCK_EXTERNAL_APIS;
else process.env.OPORTUNA_QA_BLOCK_EXTERNAL_APIS = previousBlockFlag;
console.info('Website analysis URL and public-address safeguards passed.');
