// Local backend entry point.
// The shared Express app lives in frontend/server-api/server.cjs so it can be
// reused both by this local server and by the Vercel serverless functions.
const app = require('../frontend/server-api/server.cjs');

const PORT = process.env.PORT || 5003;
const AI_MODEL = process.env.AI_MODEL || 'gemma3:1b';

if (require.main === module) {
    app.listen(PORT, () => {
        console.log(`Backend running at http://localhost:${PORT}`);
        console.log(`AI model: ${AI_MODEL}`);
    });
}

module.exports = app;
