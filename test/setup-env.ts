// e2e tests need a JWT secret; CI may set its own. DATABASE_URL must come from the environment.
process.env.JWT_ACCESS_SECRET ??= 'e2e-test-secret-not-for-production-0123456789';
process.env.NODE_ENV ??= 'test';
