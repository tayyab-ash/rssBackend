const mongoose = require('mongoose')
const { mongoUri } = require('./config')

const connectToMongo = async()=>{
    await mongoose.connect(mongoUri)
    .then(()=>{
        console.log("Connected to mongo successfully.");
    }).catch((error)=>{
        console.error(error);
    })
    
}

module.exports = connectToMongo