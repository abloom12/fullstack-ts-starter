# Deploy the API independently of the web client

Web and mobile clients need a common backend, so run the tRPC API as a
standalone Node.js LTS service that can be deployed in a portable Docker
container. This adds a service to run locally but lets either client use
the API without a running web application.

The React web client renders in the browser. The starter has no requirement
for server-rendered pages, so the web build can be served as static files.
