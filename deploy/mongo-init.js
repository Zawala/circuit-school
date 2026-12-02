// The official Mongo image runs this once when it initializes an empty volume.
db.getSiblingDB('circuit_school').createUser({
  user: 'circuit_app',
  pwd: process.env.MONGO_APP_PASSWORD,
  roles: [{ role: 'readWrite', db: 'circuit_school' }]
})
