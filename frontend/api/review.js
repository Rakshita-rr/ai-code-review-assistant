import app from '../server-api/server.cjs';

export default (req, res) => {
    req.url = '/api/review';
    return app(req, res);
};
