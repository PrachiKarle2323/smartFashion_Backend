var express=require('express');
var sql=require('mysql');

var conn=sql.createConnection({
    host:"localhost",
    password:"",
    port:3306,
    user:"root",
    database:"SmartFashion"
})

conn.connect((err,data)=>{
    if(err){
        console.log(err);
    }
    console.log(data);
})


var util=require("util");
var exe=util.promisify(conn.query).bind(conn);

module.exports=exe;