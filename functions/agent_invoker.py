import json
import boto3
import logging
import os
from botocore.exceptions import ClientError

# Configure logging
logger = logging.getLogger()
logger.setLevel(logging.INFO)

# Initialize the Bedrock AgentCore data plane client
bedrock_agentcore = boto3.client(service_name='bedrock-agentcore')

# AgentCore runtime session IDs must be at least 33 characters long
MIN_SESSION_ID_LENGTH = 33

def lambda_handler(event, context):
    """
    AWS Lambda handler for invoking an agent hosted on Amazon Bedrock AgentCore Runtime.

    :param event: Event data from API Gateway
    :param context: Lambda context
    :return: API Gateway response
    """
    logger.info(f"Received event: {json.dumps(event)}")

    # Set CORS headers for browser requests
    headers = {
        'Access-Control-Allow-Origin': '*',  # Replace with your website domain in production
        'Access-Control-Allow-Headers': 'Content-Type,Authorization',
        'Access-Control-Allow-Methods': 'POST,OPTIONS'
    }

    # Handle OPTIONS request (preflight)
    if event.get('httpMethod') == 'OPTIONS':
        logger.info("Handling OPTIONS preflight request")
        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({})
        }

    try:
        logger.info("Processing POST request")

        # Check if event body exists
        if 'body' not in event:
            logger.error("Request body is missing")
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({'error': 'Request body is missing'})
            }

        # Parse request body with error handling
        try:
            # If body is already a dict, use it directly, otherwise parse JSON
            if isinstance(event['body'], dict):
                body = event['body']
            else:
                body = json.loads(event['body'])

            logger.info(f"Parsed request body: {json.dumps(body)}")
        except json.JSONDecodeError as e:
            logger.error(f"Failed to parse request body: {str(e)}")
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({
                    'error': 'Invalid JSON in request body',
                    'details': str(e)
                })
            }

        # Check if body is empty or not a dict
        if not body or not isinstance(body, dict):
            logger.error("Request body is not a valid JSON object")
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({'error': 'Request body is not a valid JSON object'})
            }

        # Extract and validate parameters
        prompt = body.get('prompt')
        session_id = body.get('sessionId')

        if not prompt:
            logger.error("Missing required parameter: prompt")
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({'error': 'Missing required parameter: prompt'})
            }

        if not session_id:
            logger.error("Missing required parameter: sessionId")
            return {
                'statusCode': 400,
                'headers': headers,
                'body': json.dumps({'error': 'Missing required parameter: sessionId'})
            }

        logger.info(f"Processing request with sessionId: {session_id}")
        logger.info(f"User prompt: \"{prompt}\"")

        # Agent configuration
        agent_runtime_arn = os.environ['AGENT_RUNTIME_ARN']

        logger.info(f"Invoking AgentCore Runtime: {agent_runtime_arn}")

        # Invoke the agent on AgentCore Runtime
        completion = invoke_agent(agent_runtime_arn, session_id, prompt)

        # Return successful response
        logger.info("Sending successful response back to client")
        return {
            'statusCode': 200,
            'headers': headers,
            'body': json.dumps({
                'sessionId': session_id,
                'completion': completion
            })
        }

    except ClientError as e:
        logger.error(f"AWS service error: {str(e)}")
        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': 'Failed to invoke agent',
                'message': str(e)
            })
        }
    except Exception as e:
        logger.error(f"Unhandled error: {str(e)}")
        return {
            'statusCode': 500,
            'headers': headers,
            'body': json.dumps({
                'error': 'Failed to process request',
                'message': str(e)
            })
        }

def invoke_agent(agent_runtime_arn, session_id, prompt):
    """
    Sends a prompt for the agent to process and respond to.

    :param agent_runtime_arn: The ARN of the AgentCore Runtime hosting the agent.
    :param session_id: The unique identifier of the session.
    :param prompt: The prompt that you want the agent to complete.
    :return: Completion text from the agent.
    """
    try:
        logger.info("Sending request to AgentCore Runtime")
        import time
        start_time = time.time()

        # Pad the session ID to meet the AgentCore minimum length requirement
        runtime_session_id = session_id.ljust(MIN_SESSION_ID_LENGTH, '0')

        response = bedrock_agentcore.invoke_agent_runtime(
            agentRuntimeArn=agent_runtime_arn,
            runtimeSessionId=runtime_session_id,
            qualifier="DEFAULT",
            payload=json.dumps({'prompt': prompt}).encode('utf-8')
        )

        end_time = time.time()
        logger.info(f"Received response from AgentCore Runtime after {(end_time - start_time) * 1000:.2f}ms")

        content_type = response.get('contentType', '')

        if 'text/event-stream' in content_type:
            # Aggregate a streaming response
            completion = ""
            for line in response['response'].iter_lines(chunk_size=10):
                if line:
                    line = line.decode('utf-8')
                    if line.startswith('data: '):
                        completion += line[6:]
        else:
            # Standard JSON response
            response_body = response['response'].read().decode('utf-8')
            logger.info(f"Raw response body: {response_body}")
            response_data = json.loads(response_body)

            if isinstance(response_data, dict):
                if 'error' in response_data:
                    raise Exception(response_data['error'])
                completion = response_data.get('completion', '')
            else:
                completion = str(response_data)

        logger.info(f"Total response length: {len(completion)} characters")

        # Log a preview of the response (first 100 chars)
        preview_text = completion[:100] + "..." if len(completion) > 100 else completion
        logger.info(f"Response preview: \"{preview_text}\"")

        return completion

    except ClientError as e:
        logger.error(f"Couldn't invoke agent: {str(e)}")
        raise
