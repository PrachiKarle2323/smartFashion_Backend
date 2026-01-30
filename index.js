var express = require("express");
const app = express();

var cookieParser = require("cookie-parser");
var cors = require("cors");
var bcrypt = require("bcryptjs"); // use only one bcrypt
var dotenv = require("dotenv");
var jwt = require("jsonwebtoken");
var session = require("express-session");

const fs = require("fs");

dotenv.config();

var exe = require("./connection.js");
var path = require("path");

/*  MIDDLEWARE  */
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());

app.use(
  cors({
    origin: "http://localhost:3001",
    credentials: true,
  }),
);

app.use(express.static("public"));

app.use(
  session({
    resave: false,
    saveUninitialized: false,
    secret: "prachi",
  }),
);

var multer = require("multer");
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, "public/uploads/");
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, uniqueSuffix + "-" + file.originalname);
  },
});
const upload = multer({ storage });
app.use("uploads/", express.static(path.join(process.cwd(), "public/uploads")));

//payment
var Razorpay = require("razorpay");
const rz = new Razorpay({
  key_id: process.env.RAZORPAY_KEY_ID,
  key_secret: process.env.RAZORPAY_KEY_SECRET,
});
var crypto = require("crypto");

/*  ROUTES  */

app.get("/", (req, res) => {
  res.send("Welcome to Server!!!");
});

//                          API

app.get("/api/collections", async (req, res) => {
  try {
    const data = await exe("SELECT * FROM collections");
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch collections" });
  }
});
app.get("/api/accessories", async (req, res) => {
  try {
    const data = await exe("SELECT * FROM accessories");
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch accessories" });
  }
});
app.get("/api/admin", async (req, res) => {
  try {
    const data = await exe("SELECT * FROM admin");
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch admin data" });
  }
});
app.get("/api/user", async (req, res) => {
  try {
    const data = await exe("SELECT * FROM users");
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch users" });
  }
});
app.get("/api/contact", async (req, res) => {
  try {
    const data = await exe("SELECT * FROM contact");
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch contacts" });
  }
});

app.get("/api/collections/latest", async (req, res) => {
  try {
    const data = await exe(
      "SELECT * FROM collections ORDER BY id DESC LIMIT 3",
    );
    res.json(data);
  } catch (err) {
    res.status(500).json({ message: "Failed to fetch latest collections" });
  }
});

//                                             ADMIN

/*  ADMIN LOGIN (JWT + COOKIE)  */
app.post("/admin/login", async (req, res) => {
  try {
    const { admin_email, admin_pass } = req.body;

    const data = await exe("SELECT * FROM admin WHERE email = ?", [
      admin_email,
    ]);

    if (data.length === 0) {
      return res.status(401).json({ message: "Invalid email" });
    }

    const isMatch = await bcrypt.compare(admin_pass, data[0].password);

    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password" });
    }

    const token = jwt.sign({ id: data[0].id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    // LOCALHOST SAFE COOKIE
    res.cookie("token", token, {
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
      maxAge: 15 * 60 * 1000,
    });

    res.json({ message: "Login successful" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

//authorization
const verifyAdmin = (req, res, next) => {
  const token = req.cookies.token;

  if (!token) {
    return res.status(401).json({ message: "Unauthorized: Login required" });
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.admin = decoded;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
};

//for frontend
app.get("/api/me", verifyAdmin, async (req, res) => {
  const data = await exe("SELECT id, name, email FROM admin WHERE id=?", [
    req.userId,
  ]);
  res.json({
    authenticated: true,
    admin: data[0],
  });
});

//add accessories and collection
app.post(
  "/admin/add-coll",
  verifyAdmin,
  upload.single("coll_img"),
  async (req, res) => {
    try {
      const { coll_name, coll_price } = req.body;

      if (!req.file)
        return res.status(400).json({ error: "No image uploaded" });

      const image = req.file.filename;

      await exe(
        "INSERT INTO collections (name, price, image) VALUES (?, ?, ?)",
        [coll_name, coll_price, image],
      );

      res.json({ message: "Collection added successfully" });
    } catch (err) {
      console.error("Error in /admin/add-coll:", err);
      res.status(500).json({ error: err.message });
    }
  },
);

app.post(
  "/admin/add-acc",
  verifyAdmin,
  upload.single("acc_img"),
  async (req, res) => {
    const { acc_name, acc_price } = req.body;
    const image = req.file.filename;

    await exe("INSERT INTO accessories (name, price, image) VALUES (?,?,?)", [
      acc_name,
      acc_price,
      image,
    ]);

    res.json({ message: "Accessory added successfully" });
  },
);

app.delete("/admin/delete-acc/:id", verifyAdmin, async (req, res) => {
  try {
    const id = req.params.id;

    const rows = await exe("SELECT image FROM accessories WHERE id=?", [id]);

    if (rows.length === 0) {
      return res.status(404).json({ message: "Accessory not found" });
    }

    const imgPath = path.join("uploads", rows[0].image);

    if (fs.existsSync(imgPath)) {
      fs.unlinkSync(imgPath);
    }

    await exe("DELETE FROM accessories WHERE id=?", [id]);

    res.json({ message: "Accessory deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

app.delete("/admin/delete-coll/:id", verifyAdmin, async (req, res) => {
  try {
    const id = req.params.id;

    const rows = await exe("SELECT image FROM collections WHERE id=?", [id]);

    if (rows.length === 0) {
      return res.status(404).json({ message: "Collection not found" });
    }

    const imgPath = path.join("uploads", rows[0].image);

    if (fs.existsSync(imgPath)) {
      fs.unlinkSync(imgPath);
    }

    await exe("DELETE FROM collections WHERE id=?", [id]);

    res.json({ message: "Collection deleted successfully" });
  } catch (err) {
    console.error(err);
    res.status(500).json({ message: "Server error" });
  }
});

//user
app.delete("/api/user/:id", verifyAdmin, async (req, res) => {
  const id = req.params.id;
  if (!id) {
    return res.status(401).json({ message: "Id is invalid" });
  }
  var res = await exe("DELETE* FROM users WHERE id=?", [id]);
  return res.status(200).json({ message: "Delete Successfully" });
});

/*  LOGOUT  */
app.post("/admin/logout", verifyAdmin, (req, res) => {
  res.clearCookie("token");
  res.json({ message: "Logged out successfully" });
});

//                                  user

app.post("/api/signup", async (req, res) => {
  try {
    const { username, useremail, userpass } = req.body;

    const existing = await exe("SELECT * FROM users WHERE email=?", [
      useremail,
    ]);

    if (existing.length > 0) {
      return res.status(400).json({ message: "Email already exists" });
    }

    const hash = await bcrypt.hash(userpass, 10);

    await exe("INSERT INTO users(name,email,password) VALUES (?,?,?)", [
      username,
      useremail,
      hash,
    ]);

    res.json({ message: "Signup successful" });
  } catch (err) {
    res.status(500).json({ message: "Signup failed" });
  }
});
app.post("/api/login", async (req, res) => {
  try {
    const { useremail, userpass } = req.body;

    const data = await exe("SELECT * FROM users WHERE email=?", [useremail]);

    if (data.length === 0) {
      return res.status(401).json({ message: "Invalid email" });
    }

    const isMatch = await bcrypt.compare(userpass, data[0].password);
    if (!isMatch) {
      return res.status(401).json({ message: "Invalid password" });
    }

    const token = jwt.sign({ id: data[0].id }, process.env.JWT_SECRET, {
      expiresIn: "1h",
    });

    res.cookie("userToken", token, {
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
      maxAge: 60 * 60 * 1000,
    });

    res.json({ message: "Login successful" });
  } catch (err) {
    res.status(500).json({ message: "Login failed" });
  }
});
function verifyUser(req, res, next) {
  var token = req.cookies.userToken;
  if (!token) {
    return res.status(401).json({ message: "Token is missing" });
  }

  try {
    decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.userId = decoded.id;
    next();
  } catch (err) {
    return res.status(401).json({ message: "Invalid or expired token" });
  }
}
app.get("/api/user/me", verifyUser, async (req, res) => {
  const data = await exe("SELECT id, name, email FROM users WHERE id=?", [
    req.userId,
  ]);

  res.json({
    authenticated: true,
    user: data[0],
  });
});

app.post("/api/logout", (req, res) => {
  res.clearCookie("userToken");
  res.json({ message: "Logged out" });
});

app.post("/user/contact", verifyUser, async (req, res) => {
  try {
    const { name, email, message } = req.body;

    await exe(
      "INSERT INTO contact (id, name, email, message) VALUES (?,?,?,?)",
      [req.userId, name, email, message],
    );

    res.json({ message: "Message sent successfully" });
  } catch (err) {
    res.status(500).json({ message: "Something went wrong" });
  }
});

app.put("/user/update", verifyUser, async (req, res) => {
  try {
    const { username, useremail } = req.body;
    var sql = "update users set name=?, email=? where id=?";
    await exe(sql, [username, useremail, req.userId]);

    return res
      .status(200)
      .json({ message: "User details updated successfully" });
  } catch (err) {
    return res.status(500).json({ message: "Server error" });
  }
});

app.get("/api/cart", verifyUser, async (req, res) => {
  try {
    const data = await exe("SELECT * FROM cart where user_id=?", [req.userId]);
    return res.status(200).json(data);
  } catch (err) {
    return res.status(500).json({ message: "Failed to fetch cart" });
  }
});

app.post("/api/cart", verifyUser, async (req, res) => {
  try {
    // id	user_id	product_id	Name	Category	Image	Price	quantity
    const { productId, quantity, name, price, img, category } = req.body;
    var sql =
      "INSERT INTO cart(user_id,product_id,Name,Category,Image,Price,quantity) VALUES(?,?,?,?,?,?,?)";
    await exe(sql, [
      req.userId,
      productId,
      name,
      category,
      img,
      price,
      quantity,
    ]);
    return res.status(200).json({ message: "Added to cart" });
  } catch (err) {
    return res.status(500).json({ message: "Failed to fetch cart" });
  }
});



/*  SERVER  */
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server is running on ${PORT}`);
});
