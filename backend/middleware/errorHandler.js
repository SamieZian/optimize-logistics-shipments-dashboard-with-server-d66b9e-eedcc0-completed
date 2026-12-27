function errorHandler(err, req, res, next) {
  console.error(`Error: id=${req.id}`, err);

  if (res.headersSent) {
    return next(err);
  }

  const status = err.status || 500;
  // Unexpected errors can contain internal details, so those go to the log only.
  const message = status === 500 ? 'Internal Server Error' : err.message;

  res.status(status).json({ error: message });
}

module.exports = errorHandler;
