// Loaded before every test file (see "test" in package.json): a throwaway key
// so the store and deleted log can encrypt without a real .env.
process.env.DATA_KEY ??= '0123456789abcdef'.repeat(4);
