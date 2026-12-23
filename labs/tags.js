/** Every test belongs to the lab that makes it pass: vitest run --tags-filter lab14. A typing mistake in a tag is an error. */
export const tags = Array.from({ length: 28 }, (_, i) => ({ name: `lab${i + 1}`, description: `Lab ${i + 1} of Full-Stack Labs` }));
