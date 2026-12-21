import {
  Body,
  Button,
  Container,
  Heading,
  Html,
  Text,
  render,
  toPlainText,
} from 'react-email';

export async function accountMessage(
  kind: 'verify' | 'reset',
  to: string,
  url: string,
) {
  const subject =
    kind === 'verify' ? 'Verify your email' : 'Reset your password';
  const instructions =
    kind === 'verify'
      ? 'Confirm your email address to finish creating your account.'
      : 'Choose a new password for your account.';
  const html = await render(
    <Html lang="en">
      <Body style={{ fontFamily: 'system-ui, sans-serif', color: '#17252d' }}>
        <Container>
          <Heading>{subject}</Heading>
          <Text>{instructions} This link expires in one hour.</Text>
          <Button
            href={url}
            style={{
              backgroundColor: '#115e59',
              color: 'white',
              padding: '12px 20px',
              borderRadius: 8,
            }}
          >
            {subject}
          </Button>
          <Text>If you didn’t request this email, you can ignore it.</Text>
        </Container>
      </Body>
    </Html>,
  );
  return { to, subject, html, text: toPlainText(html) };
}
