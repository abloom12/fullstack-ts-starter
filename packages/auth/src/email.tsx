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

export async function verificationMessage(to: string, url: string) {
  const subject = 'Verify your email';
  const html = await render(
    <Html lang="en">
      <Body style={{ fontFamily: 'system-ui, sans-serif', color: '#17252d' }}>
        <Container>
          <Heading>{subject}</Heading>
          <Text>
            Confirm your email address to finish creating your account. This
            link expires in one hour.
          </Text>
          <Button
            href={url}
            style={{
              backgroundColor: '#115e59',
              color: 'white',
              padding: '12px 20px',
              borderRadius: 8,
            }}
          >
            Verify your email
          </Button>
          <Text>
            If you didn’t create an account, you can ignore this message.
          </Text>
        </Container>
      </Body>
    </Html>,
  );
  return { to, subject, html, text: toPlainText(html) };
}
