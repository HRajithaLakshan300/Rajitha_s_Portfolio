const express = require('express');
const cors = require('cors');
const nodemailer = require('nodemailer');
const rateLimit = require('express-rate-limit');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static('public'));

// Rate limiting
const contactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000, // 15 minutes
    max: 5, // limit each IP to 5 requests per windowMs
    message: 'Too many contact form submissions from this IP, please try again later.',
    standardHeaders: true,
    legacyHeaders: false,
});

// Email configuration
function createTransporter() {
    const emailService = process.env.EMAIL_SERVICE?.toLowerCase();

    switch (emailService) {
        case 'gmail':
            return nodemailer.createTransport({
                service: 'gmail',
                auth: {
                    user: process.env.EMAIL_USER,
                    pass: process.env.EMAIL_PASS, // App Password for Gmail
                },
            });

        case 'resend':
            // Resend uses their own SDK, but we can use SMTP
            return nodemailer.createTransport({
                host: 'smtp.resend.com',
                port: 465,
                secure: true,
                auth: {
                    user: 'resend',
                    pass: process.env.RESEND_API_KEY,
                },
            });

        case 'sendgrid':
            return nodemailer.createTransport({
                host: 'smtp.sendgrid.net',
                port: 587,
                secure: false,
                auth: {
                    user: 'apikey',
                    pass: process.env.SENDGRID_API_KEY,
                },
            });

        case 'smtp':
            return nodemailer.createTransport({
                host: process.env.SMTP_HOST,
                port: process.env.SMTP_PORT || 587,
                secure: process.env.SMTP_SECURE === 'true',
                auth: {
                    user: process.env.SMTP_USER,
                    pass: process.env.SMTP_PASS,
                },
            });

        default:
            throw new Error(`Unsupported email service: ${emailService}`);
    }
}

// Email validation
function validateEmail(email) {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
}

// Health check endpoint
app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', message: 'Server is running' });
});

// Contact form endpoint
app.post('/api/contact', contactLimiter, async (req, res) => {
    try {
        const { name, email, subject, message } = req.body;

        // Validation
        if (!name || !email || !subject || !message) {
            return res.status(400).json({
                error: 'All fields are required',
            });
        }

        if (!validateEmail(email)) {
            return res.status(400).json({
                error: 'Invalid email address',
            });
        }

        if (message.length < 10) {
            return res.status(400).json({
                error: 'Message must be at least 10 characters long',
            });
        }

        // Create transporter
        let transporter;
        try {
            transporter = createTransporter();
        } catch (error) {
            console.error('Email service error:', error);
            return res.status(500).json({
                error: 'Email service configuration error. Please contact the administrator.',
            });
        }

        // Email content
        const mailOptions = {
            from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
            to: process.env.EMAIL_TO,
            subject: `Portfolio Contact: ${subject}`,
            html: `
                <h2>New Contact Form Submission</h2>
                <p><strong>Name:</strong> ${name}</p>
                <p><strong>Email:</strong> ${email}</p>
                <p><strong>Subject:</strong> ${subject}</p>
                <p><strong>Message:</strong></p>
                <p>${message.replace(/\n/g, '<br>')}</p>
            `,
            text: `
                New Contact Form Submission
                
                Name: ${name}
                Email: ${email}
                Subject: ${subject}
                
                Message:
                ${message}
            `,
        };

        // Send email
        await transporter.sendMail(mailOptions);

        // Send confirmation email if enabled
        if (process.env.SEND_CONFIRMATION === 'true') {
            const confirmationOptions = {
                from: process.env.EMAIL_FROM || process.env.EMAIL_USER,
                to: email,
                subject: 'Thank you for contacting Rajitha Lakshan',
                html: `
                    <h2>Thank you for your message!</h2>
                    <p>Hi ${name},</p>
                    <p>I've received your message and will get back to you as soon as possible.</p>
                    <p>Best regards,<br>Rajitha Lakshan</p>
                `,
                text: `
                    Thank you for your message!
                    
                    Hi ${name},
                    
                    I've received your message and will get back to you as soon as possible.
                    
                    Best regards,
                    Rajitha Lakshan
                `,
            };

            try {
                await transporter.sendMail(confirmationOptions);
            } catch (confirmationError) {
                console.error('Confirmation email error:', confirmationError);
                // Don't fail the request if confirmation fails
            }
        }

        res.json({
            message: 'Message sent successfully!',
        });
    } catch (error) {
        console.error('Contact form error:', error);
        res.status(500).json({
            error: 'Failed to send message. Please try again later.',
        });
    }
});

// Serve static files (fallback for production)
app.get('*', (req, res) => {
    res.sendFile(__dirname + '/public/index.html');
});

// Start server
app.listen(PORT, () => {
    console.log(`Server is running on http://localhost:${PORT}`);
});

module.exports = app;


