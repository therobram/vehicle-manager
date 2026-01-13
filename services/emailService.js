const nodemailer = require('nodemailer');
require('dotenv').config();

const transporter = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: process.env.SMTP_PORT || 587,
    secure: process.env.SMTP_SECURE === 'true', // true for 465, false for other ports
    auth: {
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS
    }
});

/**
 * Envía un correo con el Excel adjunto
 * @param {string} to - Correo destino
 * @param {Buffer} excelBuffer - Buffer del archivo Excel
 * @param {string} filename - Nombre del archivo
 * @returns {Promise<void>}
 */
async function sendExcelEmail(to, excelBuffer, filename) {
    if (!process.env.SMTP_USER || !process.env.SMTP_PASS) {
        throw new Error('Configuración SMTP no encontrada en variables de entorno (SMTP_USER, SMTP_PASS)');
    }

    const mailOptions = {
        from: process.env.SMTP_FROM || '"Vehicle Manager" <noreply@vehiclemanager.com>',
        to: to,
        subject: 'Reporte de Vehículos - Vehicle Manager',
        text: 'Adjunto encontrarás el reporte de vehículos solicitado.',
        html: '<p>Hola,</p><p>Adjunto encontrarás el reporte de vehículos solicitado desde la plataforma <b>Vehicle Manager</b>.</p><br><p>Saludos,<br>Equipo Vehicle Manager</p>',
        attachments: [
            {
                filename: filename,
                content: excelBuffer
            }
        ]
    };

    await transporter.sendMail(mailOptions);
}

module.exports = { sendExcelEmail };
