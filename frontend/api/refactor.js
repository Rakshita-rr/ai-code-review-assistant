import app from '../server-api/server.cjs';

export default (req, res) => {
    req.url = '/api/refactor';
    return app(req, res);
};
