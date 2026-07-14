# Amazon Bedrock AgentCore Sample - Car Dealership Website AI Assistant

A sample AI assistant for a car dealership website using [Amazon Bedrock AgentCore](https://aws.amazon.com/bedrock/agentcore/) and the [Strands Agents SDK](https://strandsagents.com/). The agentic solution is designed to help customers:
* Find their perfect vehicle using a real-time stock inventory API
* Answer questions about the dealership using a knowledge base
* Capture customer enquiries for human follow-up
* Book vehicle test drives

The project features a basic car dealership web user interface to simulate the real world use case.

The sample code is written using the [AWS Cloud Development Kit (CDK)](https://aws.amazon.com/cdk/) in Python.

> **Note:** This project was previously built on Amazon Bedrock Agents, which is now [Amazon Bedrock Agents Classic and in maintenance mode](https://docs.aws.amazon.com/bedrock/latest/userguide/agents-classic-maintenance-mode.html). It has been migrated to a code-defined agent (Strands Agents) hosted on [Amazon Bedrock AgentCore Runtime](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/what-is-bedrock-agentcore.html). The previous agent action groups are now implemented as in-code tools, and the Amazon Bedrock Knowledge Base (unaffected by maintenance mode) is queried via the Retrieve API.

## Components

*  **Dealership Website UI**
    * Simple HTML, CSS and JavaScript code hosted in [Amazon S3](https://aws.amazon.com/s3/) and fronted by [Amazon CloudFront](https://aws.amazon.com/cloudfront/).
*  **Vehicle Inventory API**
    * Vehicle stock and specification data hosted in [Amazon DynamoDB](https://aws.amazon.com/dynamodb/) with [Amazon API Gateway](https://aws.amazon.com/api-gateway/) and [AWS Lambda](https://aws.amazon.com/lambda/) providing the API. Uses [AWS IAM auth](https://docs.aws.amazon.com/apigateway/latest/developerguide/permissions.html) on the API (M2M).
*  **Amazon Bedrock AgentCore Runtime Agent**
    * A [Strands Agents](https://strandsagents.com/) agent hosted on [Amazon Bedrock AgentCore Runtime](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agents-tools-runtime.html) as a container. The agent has in-code tools for test drive bookings, capturing enquiries to DynamoDB, querying the inventory API and searching the knowledge base.
*  **Amazon Bedrock Knowledge Base**
    * [Amazon Bedrock Knowledge Base](https://aws.amazon.com/bedrock/knowledge-bases/) containing information about the dealership for the AI assistant agent to use. Uses [Amazon OpenSearch Serverless](https://aws.amazon.com/opensearch-service/features/serverless/) for the vector store and Amazon S3 containing website HTML files as the data source. The agent queries it with the Bedrock Retrieve API via a tool.
*  **Agent Invoker API**
    * REST API to invoke the agent from the website frontend and get a response. Deployed using Amazon API Gateway and AWS Lambda calling the AgentCore `InvokeAgentRuntime` API. Uses [Amazon Cognito](https://aws.amazon.com/cognito/) for auth.

## Architecture

> **Note:** The diagrams below predate the migration to Amazon Bedrock AgentCore. The Amazon Bedrock Agent, its action group Lambda functions and the agent alias are now replaced by a single containerized Strands agent hosted on Amazon Bedrock AgentCore Runtime. The rest of the architecture is unchanged.

![Architecture diagram - agent flow](./docs/architecture-1.png)
*Architecture diagram showing the agent flow*


![Architecture diagram - action group detail](./docs/architecture-2.png)
*Architecture diagram showing knowledge base and action detail*


## Repository Structure
```
.
├── agent/                          # Containerized agent hosted on Bedrock AgentCore Runtime
│   ├── agent.py                      # Strands agent with tools for inventory, bookings, enquiries and KB search
│   ├── Dockerfile                    # linux/arm64 container image definition
│   └── requirements.txt              # Agent dependencies (bedrock-agentcore, strands-agents)
├── functions/                      # Core AWS Lambda functions
│   ├── agent_invoker.py              # Invokes the agent via the AgentCore InvokeAgentRuntime API
│   ├── get_vehicle_inventory.py      # Manages vehicle inventory data
│   └── kb_ingestion.py               # Automatically syncs the knowledge base S3 data source when files are updated/added/deleted
├── dealership_ai_cdk/              # AWS CDK infrastructure code
│   └── dealership_ai_cdk_stack.py    # Main infrastructure stack
├── inventory_seed/                 # Initial vehicle inventory data for Amazon DynamoDB
│   └── inventory.json                # DynamoDB JSON data to populate the database - modify as you wish
├── website/                        # Frontend web application
│   ├── index.html
│   ├── script.js
│   ├── styles.css
│   ├── valuations.html
│   └── aboutus.html
```

## Usage Instructions
### Prerequisites
- Python 3.13 or higher
- AWS CLI configured with appropriate credentials
- Node.js and npm (for CDK deployment)
- AWS CDK CLI installed (`npm install -g aws-cdk`)
- Docker (or a compatible builder) running locally - the agent container image is built during deployment
- An AWS account with permissions to create required resources
- An [AWS Region where Amazon Bedrock AgentCore is available](https://docs.aws.amazon.com/bedrock-agentcore/latest/devguide/agentcore-regions.html). The CDK uses your configured AWS CLI region (`AWS_DEFAULT_REGION` or `aws configure`). If no region is configured, it defaults to `us-west-2 (Oregon)`.
- By default the project uses the `Anthropic Claude Sonnet 5` foundation model for the agent via a [cross-region inference profile](https://docs.aws.amazon.com/bedrock/latest/userguide/cross-region-inference.html) that is automatically selected based on your deployment region (US, EU, or AP). You can override the model via the `agent_model_id` variable in the CDK stack.

### Installation

1. Clone the repository:
```bash
git clone https://github.com/aws-samples/sample-bedrock-agent-dealership-ai-assistant.git
cd sample-bedrock-agent-dealership-ai-assistant
```

2. Create and activate a Python virtual environment:
```bash
# Linux/MacOS
python3 -m venv .venv
source .venv/bin/activate

# Windows
python -m venv .venv
.venv\Scripts\activate.bat
```

3. Install dependencies:
```bash
pip install -r requirements.txt
pip install -r requirements-dev.txt
```

4. Enable Amazon Bedrock model access in the region you are using by [following these instructions](https://docs.aws.amazon.com/bedrock/latest/userguide/model-access-modify.html). By default the project requires the following Models:
```
Anthropic Claude Sonnet 5 (us|eu|ap.anthropic.claude-sonnet-5)
Amazon Titan Text Embeddings V2 (amazon.titan-embed-text-v2:0)
```

5. Deploy the infrastructure:
```bash
cdk deploy
```

### Synchronizing the Knowledge Base S3 data source (first time only)

Once the CDK stack has deployed successfully you will need sync the Amazon Bedrock Knowledge Base data source. This is only required after first deployment. An S3 event trigger has been configured to automatically resync when files are created/removed from the bucket.

Run the following commmand:
```bash
aws bedrock-agent start-ingestion-job --data-source-id <value> --knowledge-base-id <value> --region <value>
```

### Testing

1. Once the CDK deployment is complete browse to the `DealershipWebsite` output URL. e.g. `https://<distribution-name>.cloudfront.net`

2. Create a test user in the Amazon Cognito User Pool:
```bash
aws cognito-idp admin-create-user \
    --user-pool-id <UserPoolId from CDK output> \
    --username testuser \
    --user-attributes Name=email,Value=your@email.com Name=email_verified,Value=true \
    --temporary-password 'TempPass1!' \
    --region <your-region>
```
You will be prompted to set a permanent password on first sign-in.

3. Click `Sign In` on the website and log in with the username and temporary password you created. You will be asked to set a new password.

4. Once signed in, click `Chat with us` in the bottom right hand corner to test!


## Example prompts

Below are some suggested prompts to get you started. Be sure to test using your own!

At times the AI assistant will prompt for an email address to capture an enquiry. This does not have to be a valid email. The enquiry will be logged to the `dealership-enquiries` DynamoDB table.

```
USER: Help me find a car
```

```
USER: What time is the dealership open tomorrow?
```

```
USER: What is the most economical car you have in stock?
```

```
USER: Can I part-exchange my car?
```

```
USER: I'd like to schedule a test drive for vehicle [x]
```

```
USER: What are the benefits of buying electric?
```

![Website screenshot](./docs/website-screenshot.jpg)

## Cleaning Up
**WARNING:** this project is configured to delete DynamoDB table and S3 bucket data by default. Ensure you save anything you wish to keep before running cdk destroy.

Resources can be deleted by running:
```bash
cdk destroy
```


## Security

See [CONTRIBUTING](CONTRIBUTING.md#security-issue-notifications) for more information.

## License

This library is licensed under the MIT-0 License. See the LICENSE file.

