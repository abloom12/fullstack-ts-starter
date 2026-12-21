# Keep applications and shared packages in one workspace

Web and mobile clients need to evolve alongside the API they consume.
Use a pnpm workspace with Turborepo so changes to a shared contract and
its consumers can be developed and checked together. Keep code in its
owning application until there is a concrete reason to extract a package.
