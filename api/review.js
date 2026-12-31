const app = require('../frontend/server-api/server.cjs');

module.exports = (req, res) => {
    req.url = '/api/review';
    return app(req, res);
};
