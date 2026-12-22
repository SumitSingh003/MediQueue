const express = require('express');
const app = express();

app.use(express.json());
app.use(require('./routes/token.routes'));
app.use(require('./routes/slot.routes'));
app.use(require('./routes/doctor.routes'));


module.exports = app;
