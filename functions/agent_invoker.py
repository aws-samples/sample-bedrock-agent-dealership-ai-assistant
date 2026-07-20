import json
import boto3
import logging
import os
from botocore.exceptions import ClientError

logger = logging.getLogger()
logger.setLevel(logging.INFO)

bedrock_agentcore = boto3.client(service_name='bedrock-agentcore')

# AgentCore runtime session IDs must be at least 33 characters long
MIN_SESSION_ID_LENGTH = 33


def lambda_handler(event, context):
    """
    Lambda handler for invoking an agent on Amazon Bedrock AgentCore Runtime.
    """
    logger.info(f"Received request: {event.get('httpMethod')} {event.get('path')} requestId={event.get('requestContext', {}).get('requestId')}")

    headers = {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Access-Control-Allow-Methods': 'POST,OPTIONS',
        'Content-Type': 'text/plain; charset=utf-8',
    }

    # Handle OPTIONS request (preflight)
    if event.get('httpMethod') == 'OPTIONS':
        return {'statusCode': 200, 'headers': headers, 'body': ''}

    try:
        # Parse request body
        if not event.get('body'):
            return _error_response(headers, 400, 'Request body is missing')

        body = event['body'] if isinstance(event['body'], dict) else json.loads(event['body'])

        prompt = body.get('prompt')
        session_id = body.get('sessionId')

        if not prompt:
            return _error_response(headers, 400, 'Missing required parameter: prompt')
        if not session_id:
            return _error_response(headers, 400, 'Missing required parameter: sessionId')

        logger.info(f"Processing request with sessionId: {session_id}")

        agent_runtime_arn = os.environ['AGENT_RUNTIME_ARN']

        # Pad the session ID to meet the AgentCore minimum length requirement.
        # Use a separator before padding to prevent prefix collisions.
        runtime_session_id = (session_id + '-').ljust(MIN_SESSION_ID_LENGTH, '0')

        logger.info(f"Invoking AgentCore Runtime: {agent_runtime_arn}")

        response = bedrock_agentcore.invoke_agent_runtime(
            agentRuntimeArn=agent_runtime_arn,
            runtimeSessionId=runtime_session_id,
            qualifier="DEFAULT",
            payload=json.dumps({'prompt': prompt}).encode('utf-8'),
        )

        content_type = response.get('contentType', '')
        completion = ""

        if 'text/event-stream' in content_type:
            for line in response['response'].iter_lines(chunk_size=10):
                if line:
                    decoded = line.decode('utf-8')
                    if decoded.startswith('data: '):
                        completion += decoded[6:]
                    else:
                        completion += decoded
        else:
            response_body = response['response'].read().decode('utf-8')
            logger.info(f"Raw response body: {response_body}")
            response_data = json.loads(response_body)

            if isinstance(response_data, dict):
                if 'error' in response_data:
                    return _error_response(headers, 500, response_data['error'])
                completion = response_data.get('completion', '')
            else:
                completion = str(response_data)

        logger.info(f"Response length: {len(completion)} characters")

        return {
            'statusCode': 200,
            'headers': headers,
            'body': completion
        }

    except ClientError as e:
        logger.error(f"AWS service error: {str(e)}")
        return _error_response(headers, 500, 'An internal error occurred. Please try again later.')
    except Exception as e:
        logger.error(f"Unhandled error: {str(e)}")
        return _error_response(headers, 500, 'An internal error occurred. Please try again later.')


def _error_response(headers, status_code, message):
    return {
        'statusCode': status_code,
        'headers': headers,
        'body': f'Error: {message}'
    }
