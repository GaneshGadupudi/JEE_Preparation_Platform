const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[character]);

export function createMentorActivationEmail({
  email,
  fullName,
  applicationId,
  activationUrl,
  loginUrl,
}) {
  const safeName = escapeHtml(fullName);
  const safeApplicationId = escapeHtml(applicationId);
  const safeEmail = escapeHtml(email);
  const safeActivationUrl = escapeHtml(activationUrl);
  const safeLoginUrl = escapeHtml(loginUrl);

  return {
    to: email,
    subject: `Congratulations! Your JEE Mentor Application (${applicationId}) is Accepted`,
    text: `Dear ${fullName},\n\nYour mentor application (${applicationId}) has been accepted. Set your password and activate your account using this link, valid for 72 hours:\n${activationUrl}\n\nYou can sign in with ${email} at:\n${loginUrl}\n\nBest regards,\nJEE Preparation Platform`,
    html: `
      <div style="font-family: sans-serif; color: #18223c; max-width: 600px; margin: 0 auto; line-height: 1.6;">
        <div style="background-color: #eafaf7; padding: 24px; border-radius: 16px; border: 1px solid #a7f3d0;">
          <h2 style="color: #247b70; margin-top: 4px;">Application Accepted</h2>
          <p>Dear <strong>${safeName}</strong>,</p>
          <p>Your mentor application <strong>(${safeApplicationId})</strong> has been accepted.</p>
          <p>Your mentor login ID is <strong>${safeEmail}</strong>. Set your password and activate your account using the link below. It is valid for 72 hours.</p>
          <p><a href="${safeActivationUrl}" style="background-color: #2c967b; color: white; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;">Set Password &amp; Activate Account</a></p>
          <p>If the button does not work, copy this link into your browser:<br/><a href="${safeActivationUrl}">${safeActivationUrl}</a></p>
          <p>You can sign in later at <a href="${safeLoginUrl}">${safeLoginUrl}</a>.</p>
          <p>Best regards,<br/>JEE Preparation Platform</p>
        </div>
      </div>
    `,
  };
}

export function createMentorTemporaryPasswordEmail({
  email,
  fullName,
  applicationId,
  temporaryPassword,
  loginUrl,
}) {
  const safeName = escapeHtml(fullName);
  const safeApplicationId = escapeHtml(applicationId);
  const safeEmail = escapeHtml(email);
  const safeTemporaryPassword = escapeHtml(temporaryPassword);
  const safeLoginUrl = escapeHtml(loginUrl);

  return {
    to: email,
    subject: `Your JEE Mentor account is ready (${applicationId})`,
    text: `Dear ${fullName},\n\nYour mentor application (${applicationId}) has been accepted. Sign in with your registered email address (${email}) and this temporary password:\n\n${temporaryPassword}\n\nYou will be required to choose a new password before you can access the Mentor Desk. Do not share this temporary password.\n\nSign in at: ${loginUrl}\n\nBest regards,\nJEE Preparation Platform`,
    html: `
      <div style="font-family: sans-serif; color: #18223c; max-width: 600px; margin: 0 auto; line-height: 1.6;">
        <div style="background-color: #eafaf7; padding: 24px; border-radius: 16px; border: 1px solid #a7f3d0;">
          <h2 style="color: #247b70; margin-top: 4px;">Your mentor account is ready</h2>
          <p>Dear <strong>${safeName}</strong>,</p>
          <p>Your mentor application <strong>(${safeApplicationId})</strong> has been accepted.</p>
          <p>Sign in with <strong>${safeEmail}</strong> and this temporary password:</p>
          <p style="padding: 14px; background: white; border: 1px solid #dfe5ef; border-radius: 10px; font-family: monospace; font-size: 18px; font-weight: bold; word-break: break-all;">${safeTemporaryPassword}</p>
          <p>You will be required to choose a new password before accessing the Mentor Desk. Do not share this temporary password.</p>
          <p><a href="${safeLoginUrl}" style="background-color: #2c967b; color: white; padding: 12px 24px; border-radius: 10px; text-decoration: none; font-weight: bold; display: inline-block;">Log in</a></p>
          <p>Best regards,<br/>JEE Preparation Platform</p>
        </div>
      </div>
    `,
  };
}