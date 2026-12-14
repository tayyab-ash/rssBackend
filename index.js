const { port, corsOrigins } = require('./config')
const connectToMongo = require('./db')
const express = require('express')
const cors = require('cors');
connectToMongo()

const app = express()

app.use(cors({ origin: corsOrigins }));
app.use(express.json())

// app.get('/', (req, res) => {
//   res.send('Hello Worlds')
// })

//Available Routes
app.use('/api/auth', require('./routes/auth'))
app.use('/api/catagories', require('./routes/catagories'))
app.use('/api/sites', require('./routes/sites'))
app.use('/api/folders', require('./routes/folders'))
app.use('/api/items', require('./routes/items'))
app.use('/api/feed', require('./routes/feed'))

// app.use('/api/notes', require('./routes/notes'))

app.listen(port, () => {
  console.log(`ZenFeed API listening on port http://localhost:${port}`)
})
